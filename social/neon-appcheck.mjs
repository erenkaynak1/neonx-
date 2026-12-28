// Set the PUBLIC Enterprise site key registered for this web app before deploying.
// Never put a reCAPTCHA secret or service account in browser code.
const siteKey = '';
let instance;
export async function checkToken(app) {
  if (!siteKey) throw Error('App Check yapılandırılmadı.');
  const {initializeAppCheck, ReCaptchaEnterpriseProvider, getToken} =
    await import('https://www.gstatic.com/firebasejs/12.16.0/firebase-app-check.js');
  instance ??= initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(siteKey),
    isTokenAutoRefreshEnabled: true
  });
  return (await getToken(instance)).token;
}
