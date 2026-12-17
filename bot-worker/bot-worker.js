// NEON XI — Telegram bildirim botu (Cloudflare Worker).
// Her pazartesi 10:17'de (İstanbul) DeepSeek kalan bakiyesini Telegram'a yazar; /bakiye komutuyla istendiği an da yazar.
// Sadece rakam yazar: uyarı ya da yorum eklemez.
//
// Gizli değişkenler (Cloudflare → neonxi-bot → Settings → Variables and Secrets), hepsi "Secret":
//   TELEGRAM_BOT_TOKEN      BotFather'ın verdiği token. Koda ya da sohbete asla yazılmaz.
//   TELEGRAM_WEBHOOK_SECRET Kendi uydurduğun uzun rastgele bir metin (harf, rakam, _ ve -). Telegram'ın gönderdiği
//                           mesajları doğrular; /kurulum adresini de korur.
//   TELEGRAM_CHAT_ID        Botun cevap vereceği tek sohbet. Bilmiyorsan boş bırak, bota /start yaz: kimliğini söyler.
//   DEEPSEEK_API_KEY        Hakem Worker'daki ile aynı DeepSeek anahtarı.
//
// Kurulum: deploy et, değişkenleri ekle, sonra tarayıcıda bir kez
//   https://<worker adresi>/kurulum?gizli=<TELEGRAM_WEBHOOK_SECRET>
// aç: Telegram'a webhook'u ve komut listesini kaydeder.

import {notify,summary} from './moderation.js';

const TELEGRAM = 'https://api.telegram.org';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'POST' && url.pathname === '/telegram') return telegramWebhook(request, env);
    if (request.method === 'GET' && url.pathname === '/kurulum') return kurulum(url, env);
    return new Response('NEON bot', { status: 200 });
  },
  async scheduled(controller, env) {
    if (!env.TELEGRAM_CHAT_ID) { console.log('NEON bot: TELEGRAM_CHAT_ID yok, haftalık mesaj atlanıyor'); return; }
    if (controller.cron === '17 7 * * 1') await mesajGonder(env, env.TELEGRAM_CHAT_ID, await bakiyeMetni(env));
    else if (controller.cron === '*/5 * * * *') { try { await notify(env, async text => (await telegram(env,'sendMessage',{chat_id:env.TELEGRAM_CHAT_ID,text,disable_web_page_preview:true})).ok === true); } catch { console.log('NEON moderation: notification check failed'); } }
  },
};

async function telegramWebhook(request, env) {
  const gizli = request.headers.get('x-telegram-bot-api-secret-token') || '';
  if (!env.TELEGRAM_WEBHOOK_SECRET || !esit(gizli, env.TELEGRAM_WEBHOOK_SECRET)) return new Response('izin yok', { status: 403 });
  let update;
  try { update = await request.json(); } catch { return new Response('ok'); }
  const msg = update?.message;
  const chatId = msg?.chat?.id;
  const metin = String(msg?.text || '').trim();
  const normalMetin = metin.toLocaleLowerCase('tr-TR').replace(/[?!.]+$/u, '').trim().replace(/\s+/gu, ' ');
  const bakiyeSorusu = /^(?:deepseek )?(?:ap[ıi] )?bakiye(?:miz|m)? (?:ne kadar|ka[çc])(?: kald[ıi])?$/u.test(normalMetin);
  const komut = metin.split(/[\s@]/)[0].toLowerCase();
  if (!chatId || (!komut.startsWith('/') && !bakiyeSorusu)) return new Response('ok');

  const sahip = env.TELEGRAM_CHAT_ID && String(chatId) === String(env.TELEGRAM_CHAT_ID);
  if (!sahip) {
    // Sahip tanımlı değilse kurulum için kimliği söyle; tanımlıysa yabancılara hiçbir şey söyleme.
    if (!env.TELEGRAM_CHAT_ID && komut === '/start') {
      await mesajGonder(env, chatId, `Sohbet kimliğin: ${chatId}\nBunu Cloudflare'de TELEGRAM_CHAT_ID olarak ekle.`);
    }
    return new Response('ok');
  }
  if (komut === '/bakiye' || bakiyeSorusu) await mesajGonder(env, chatId, await bakiyeMetni(env));
  else if (['/sikayetler','/hatalar','/istatistik'].includes(komut)) { if(msg.chat.type !== 'private') return new Response('ok'); try { await mesajGonder(env,chatId,await summary(env,komut)); } catch { await mesajGonder(env,chatId,'Moderasyon verileri okunamadı.'); } }
  else if (komut === '/start' || komut === '/yardim') await mesajGonder(env, chatId, 'Komutlar:\n/bakiye — DeepSeek kalan bakiye\n/sikayetler — Bekleyen bildirimler\n/hatalar — Teknik hatalar\n/istatistik — Moderasyon özeti\nHer pazartesi 10:17\'de bakiyeyi kendiliğinden yazarım.');
  return new Response('ok');
}

async function kurulum(url, env) {
  const gizli = url.searchParams.get('gizli') || '';
  if (!env.TELEGRAM_WEBHOOK_SECRET || !esit(gizli, env.TELEGRAM_WEBHOOK_SECRET)) return json({ hata: 'izin yok' }, 403);
  if (!env.TELEGRAM_BOT_TOKEN) return json({ hata: 'TELEGRAM_BOT_TOKEN tanımlı değil' }, 503);
  const webhook = await telegram(env, 'setWebhook', {
    url: `${url.origin}/telegram`, secret_token: env.TELEGRAM_WEBHOOK_SECRET, allowed_updates: ['message'], drop_pending_updates: true,
  });
  const komutlar = await telegram(env, 'setMyCommands', { commands: [{ command: 'bakiye', description: 'DeepSeek kalan bakiye' }, {command:'sikayetler',description:'Bekleyen bildirimler'}, {command:'hatalar',description:'Teknik hatalar'}, {command:'istatistik',description:'Moderasyon özeti'}] });
  return json({ webhook: webhook.ok, komutlar: komutlar.ok, sahipTanimli: !!env.TELEGRAM_CHAT_ID, detay: webhook.description || '' });
}

export async function bakiyeMetni(env) {
  if (!env.DEEPSEEK_API_KEY) return 'DeepSeek bakiyesi okunamadı: DEEPSEEK_API_KEY tanımlı değil.';
  try {
    const r = await fetch('https://api.deepseek.com/user/balance', {
      headers: { authorization: `Bearer ${env.DEEPSEEK_API_KEY}` }, signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) return `DeepSeek bakiyesi okunamadı: DeepSeek ${r.status} döndü.`;
    const v = await r.json();
    const satirlar = (v.balance_infos || []).map((b) =>
      `DeepSeek kalan bakiye: ${b.total_balance} ${b.currency} (yüklenen ${b.topped_up_balance}, hediye ${b.granted_balance})`);
    if (!satirlar.length) return 'DeepSeek bakiyesi okunamadı: cevapta bakiye yok.';
    return satirlar.join('\n');
  } catch {
    return 'DeepSeek bakiyesi okunamadı: zaman aşımı.';
  }
}

async function mesajGonder(env, chatId, text) {
  const r = await telegram(env, 'sendMessage', { chat_id: chatId, text, disable_web_page_preview: true });
  if (!r.ok) console.log('NEON bot: mesaj gönderilemedi', r.description || '');
}

async function telegram(env, metod, govde) {
  try {
    const r = await fetch(`${TELEGRAM}/bot${env.TELEGRAM_BOT_TOKEN}/${metod}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(govde), signal: AbortSignal.timeout(10000),
    });
    return await r.json().catch(() => ({ ok: false, description: `HTTP ${r.status}` }));
  } catch (e) {
    return { ok: false, description: String(e?.message || e) };
  }
}

function esit(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let fark = 0;
  for (let i = 0; i < a.length; i++) fark |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return fark === 0;
}

function json(veri, status = 200) {
  return new Response(JSON.stringify(veri), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });
}
