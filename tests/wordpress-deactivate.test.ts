// @vitest-environment jsdom
/**
 * WordPress deactivation survey (class-consentful-deactivate.php): a required
 * one-tap reason before deactivating, "Prefer not to say" sends nothing, other
 * answers send only the reason code. Off in the restricted (no-connection) build.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const PLUGIN = resolve(__dirname, '../apps/wordpress-plugin/plugin/consentful') + '/';
const php = readFileSync(PLUGIN + 'includes/class-consentful-deactivate.php', 'utf8');
const main = readFileSync(PLUGIN + 'consentful.php', 'utf8');
const readme = readFileSync(PLUGIN + 'readme.txt', 'utf8');
const js = php.split("<<<'JS'\n")[1]!.split('\nJS;')[0]!;
const codes = [...php.matchAll(/'([a-z_]+)'\s+=> __\(/g)].map((m) => m[1]);

describe('deactivation survey: PHP wiring', () => {
  it('is loaded and registered by the plugin', () => {
    expect(main).toContain("includes/class-consentful-deactivate.php");
    expect(main).toContain('( new Consentful_Deactivate() )->register();');
  });

  it('is off in the restricted build and only for admins who can deactivate', () => {
    expect(php).toContain("current_user_can( 'activate_plugins' ) && ! CONSENTFUL_RESTRICTED");
  });

  it('offers the quick answers, ending with Prefer not to say', () => {
    expect(codes).toEqual(['temporary', 'switching', 'missing_feature', 'not_working', 'too_expensive', 'project_ended', 'other', 'none']);
  });

  it('is disclosed in the readme', () => {
    expect(readme).toMatch(/When you deactivate[\s\S]*Prefer not to say" sends nothing/);
  });
});

describe('deactivation survey: behaviour', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    const radios = codes.map((c) => `<label><input type="radio" name="consentful_reason" value="${c}" /></label>`).join('');
    document.body.innerHTML = `
      <table><tr data-plugin="consentful/consentful.php"><td><span class="deactivate"><a href="plugins.php?action=deactivate&plugin=consentful">Deactivate</a></span></td></tr></table>
      <dialog id="consentful-deactivate"><form method="dialog">${radios}
        <button type="button" data-consentful-cancel>Cancel</button>
        <button type="button" data-consentful-go disabled>Deactivate</button>
      </form></dialog>`;
    const dialog = document.getElementById('consentful-deactivate') as HTMLDialogElement;
    dialog.showModal = function () { this.setAttribute('open', ''); };
    dialog.close = function () { this.removeAttribute('open'); };
    fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 202 })));
    vi.stubGlobal('fetch', fetchMock);
    (window as unknown as Record<string, unknown>)['CONSENTFUL_DEACTIVATE'] = {
      plugin: 'consentful/consentful.php',
      endpoint: 'https://consentful.theplugins.co/v1/events',
      version: '0.4.5',
    };
    new Function(js)();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  const dialog = () => document.getElementById('consentful-deactivate') as HTMLDialogElement;
  const go = () => dialog().querySelector<HTMLButtonElement>('[data-consentful-go]')!;
  const pick = (code: string) => {
    const r = dialog().querySelector<HTMLInputElement>(`input[value="${code}"]`)!;
    r.checked = true;
    r.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const clickDeactivate = () => {
    const ev = new MouseEvent('click', { bubbles: true, cancelable: true });
    document.querySelector('.deactivate a')!.dispatchEvent(ev);
    return ev;
  };

  it('stops the deactivate link and requires an answer', () => {
    expect(clickDeactivate().defaultPrevented).toBe(true);
    expect(dialog().hasAttribute('open')).toBe(true);
    expect(go().disabled).toBe(true);
    pick('switching');
    expect(go().disabled).toBe(false);
  });

  it('Prefer not to say sends nothing', async () => {
    clickDeactivate();
    pick('none');
    go().click();
    await new Promise((r) => setTimeout(r, 10));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('a reason sends only the code, version and install id', async () => {
    localStorage.setItem('consentful:install-id', 'cf_0123456789abcdef0123');
    clickDeactivate();
    pick('missing_feature');
    go().click();
    await new Promise((r) => setTimeout(r, 10));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://consentful.theplugins.co/v1/events');
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({ installId: 'cf_0123456789abcdef0123', platform: 'wordpress', version: '0.4.5' });
    expect(body.events).toEqual([{ event: 'uninstall', props: { reason: 'missing_feature', kind: 'deactivate' }, ts: expect.any(String) }]);
    expect(init.body as string).not.toContain(location.hostname || 'localhost');
  });

  it('Cancel closes without deactivating', () => {
    clickDeactivate();
    dialog().querySelector<HTMLButtonElement>('[data-consentful-cancel]')!.click();
    expect(dialog().hasAttribute('open')).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
