// No hardware capture and no speaker output, including browser or OS speech services.
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || '../../../.venv/node_modules/playwright/index.mjs'
);
export async function launch(options = {}) {
  const browser = await chromium.launch({
    ...options,
    channel: 'chrome',
    headless: true,
    args: [
      ...new Set([
        ...(options.args || []),
        '--mute-audio',
        '--disable-speech-api',
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
      ]),
    ],
  });
  const createContext = browser.newContext.bind(browser);
  browser.newContext = async (options) => {
    const context = await createContext(options);
    await context.addInitScript(() => {
      window.qaSpeech = [];
      // Do not even retain a reference to the native speech implementation.
      Object.defineProperty(window, 'speechSynthesis', {
        configurable: false,
        value: {
          cancel() {},
          speak(u) {
            window.qaSpeech.push({ lang: u.lang, text: u.text });
          },
        },
      });
      if (!window.SpeechSynthesisUtterance)
        window.SpeechSynthesisUtterance = class {
          constructor(text) {
            this.text = text;
          }
        };
      window.SpeechRecognition = window.webkitSpeechRecognition = undefined;
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function (...args) {
        this.muted = true;
        return play.apply(this, args);
      };
    });
    return context;
  };
  browser.newPage = async (opts) => (await browser.newContext(opts)).newPage();
  return browser;
}
