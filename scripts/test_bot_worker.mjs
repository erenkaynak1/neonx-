// Telegram bot Worker testleri: node scripts/test_bot_worker.mjs
import assert from 'node:assert/strict';
import bot, { bakiyeMetni } from '../bot-worker/bot-worker.js';

const gonderilen = [];
let bakiyeCevabi = { status: 200, body: { is_available: true, balance_infos: [{ currency: 'USD', total_balance: '4.20', granted_balance: '0.00', topped_up_balance: '4.20' }] } };
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  if (url.includes('api.deepseek.com/user/balance')) return new Response(JSON.stringify(bakiyeCevabi.body), { status: bakiyeCevabi.status });
  if (url.startsWith('https://api.telegram.org/bot')) {
    gonderilen.push({ metod: url.split('/').pop(), govde: JSON.parse(init.body) });
    return new Response(JSON.stringify({ ok: true }));
  }
  throw new Error('beklenmeyen istek ' + url);
};
const env = { TELEGRAM_BOT_TOKEN: 't', TELEGRAM_WEBHOOK_SECRET: 'gizli-123', TELEGRAM_CHAT_ID: '42', DEEPSEEK_API_KEY: 'k' };
const guncelleme = (chatId, text, gizli = 'gizli-123') => new Request('https://bot.example/telegram', {
  method: 'POST', headers: { 'x-telegram-bot-api-secret-token': gizli, 'content-type': 'application/json' },
  body: JSON.stringify({ message: { chat: { id: chatId }, text } }),
});

// Bakiye metni: sadece rakam, uyarı yok.
assert.equal(await bakiyeMetni(env), 'DeepSeek kalan bakiye: 4.20 USD (yüklenen 4.20, hediye 0.00)');

// /bakiye sahibine cevap verir.
assert.equal((await bot.fetch(guncelleme(42, '/bakiye'), env)).status, 200);
assert.equal(gonderilen.length, 1);
assert.deepEqual(gonderilen[0].govde.chat_id, 42);
assert.match(gonderilen[0].govde.text, /4\.20 USD/);

// /bakiye@botadi biçimi de çalışır.
await bot.fetch(guncelleme(42, '/bakiye@NeonUyari_bot'), env);
assert.equal(gonderilen.length, 2);

// Yabancıya hiçbir şey söylemez.
await bot.fetch(guncelleme(99, '/bakiye'), env);
await bot.fetch(guncelleme(99, '/start'), env);
assert.equal(gonderilen.length, 2);

// Yanlış webhook sırrı reddedilir.
assert.equal((await bot.fetch(guncelleme(42, '/bakiye', 'yanlis-123'), env)).status, 403);
assert.equal((await bot.fetch(guncelleme(42, '/bakiye', ''), { ...env, TELEGRAM_WEBHOOK_SECRET: '' })).status, 403);
assert.equal(gonderilen.length, 2);

// Sahip tanımlı değilken /start kimliği söyler, /bakiye cevaplanmaz.
const kurulumEnv = { ...env, TELEGRAM_CHAT_ID: '' };
await bot.fetch(guncelleme(77, '/bakiye'), kurulumEnv);
assert.equal(gonderilen.length, 2);
await bot.fetch(guncelleme(77, '/start'), kurulumEnv);
assert.equal(gonderilen.length, 3);
assert.match(gonderilen[2].govde.text, /Sohbet kimliğin: 77/);

// Haftalık zamanlayıcı sahibe yazar; sahip yoksa yazmaz.
await bot.scheduled({ cron: '17 7 * * 1' }, env);
assert.equal(gonderilen.length, 4);
assert.equal(gonderilen[3].govde.chat_id, '42');
await bot.scheduled({ cron: '17 7 * * 1' }, kurulumEnv);
assert.equal(gonderilen.length, 4);

// DeepSeek hatası tek cümle.
bakiyeCevabi = { status: 401, body: {} };
assert.equal(await bakiyeMetni(env), 'DeepSeek bakiyesi okunamadı: DeepSeek 401 döndü.');
assert.equal(await bakiyeMetni({ ...env, DEEPSEEK_API_KEY: '' }), 'DeepSeek bakiyesi okunamadı: DEEPSEEK_API_KEY tanımlı değil.');

// /kurulum: sır yanlışsa 403, doğruysa webhook ve komutları kaydeder.
assert.equal((await bot.fetch(new Request('https://bot.example/kurulum?gizli=x'), env)).status, 403);
const k = await (await bot.fetch(new Request('https://bot.example/kurulum?gizli=gizli-123'), env)).json();
assert.equal(k.webhook, true);
const webhook = gonderilen.find((g) => g.metod === 'setWebhook');
assert.equal(webhook.govde.url, 'https://bot.example/telegram');
assert.equal(webhook.govde.secret_token, 'gizli-123');

// Düz metin sorusu yalnızca yetkili sohbetten cevaplanır.
bakiyeCevabi = { status: 200, body: { balance_infos: [{ currency: 'USD', total_balance: '4.20', granted_balance: '0.00', topped_up_balance: '4.20' }] } };
const onceki = gonderilen.length;
const sorular = ['api bakiyemiz kaç', 'DeepSeek API  bakiyemiz kaç?', 'API bakiyem kac', 'Bakiyem ne kadar?', 'bakiye ne kadar kaldı', 'Bakiyemiz kaç?'];
for (const soru of sorular) {
  await bot.fetch(guncelleme(42, soru), env);
  assert.match(gonderilen.at(-1).govde.text, /4\.20 USD/);
}
assert.equal(gonderilen.length, onceki + sorular.length);
await bot.fetch(guncelleme(99, 'api bakiyemiz kaç'), env);
await bot.fetch(guncelleme(42, 'başka bir mesaj'), env);
await bot.fetch(guncelleme(42, 'bakiyem ne kadar olmalı sence'), env);
assert.equal(gonderilen.length, onceki + sorular.length);

console.log('bot worker testleri geçti ✓');
