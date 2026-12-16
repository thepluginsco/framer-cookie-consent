<?php
/**
 * Deactivation survey on the Plugins screen.
 *
 * Clicking "Deactivate" on Consentful's row opens a one-tap question: why are
 * you deactivating? Picking an answer is required, but one answer is "Prefer
 * not to say", which deactivates and sends nothing. Any other answer sends only
 * its reason code (no site content, no free text, no domain) to Consentful's
 * event intake, with the anonymous install id the settings screen already uses.
 * Sending happens only when the admin clicks "Deactivate" with that answer
 * picked: that click is the consent.
 *
 * Not loaded in the restricted build, which never contacts Consentful.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Consentful_Deactivate {

	const HANDLE   = 'consentful-deactivate';
	const ENDPOINT = 'https://consentful.theplugins.co/v1/events';

	public function register() {
		add_action( 'admin_enqueue_scripts', array( $this, 'enqueue' ) );
		// Not `admin_footer-plugins.php`: that runs after the footer scripts, so the
		// script would look for the dialog before it exists.
		add_action( 'admin_footer', array( $this, 'render' ) );
	}

	/** Answers, in display order. `none` = Prefer not to say (nothing is sent). */
	private function reasons() {
		return array(
			'temporary'       => __( 'Temporary: I’m debugging or will be back', 'consentful' ),
			'switching'       => __( 'Switching to another cookie plugin', 'consentful' ),
			'missing_feature' => __( 'A feature I need is missing', 'consentful' ),
			'not_working'     => __( 'Something didn’t work', 'consentful' ),
			'too_expensive'   => __( 'It costs too much', 'consentful' ),
			'project_ended'   => __( 'The site or client project ended', 'consentful' ),
			'other'           => __( 'Something else', 'consentful' ),
			'none'            => __( 'Prefer not to say', 'consentful' ),
		);
	}

	private function applies() {
		return current_user_can( 'activate_plugins' ) && ! CONSENTFUL_RESTRICTED;
	}

	public function enqueue( $hook_suffix ) {
		if ( 'plugins.php' !== $hook_suffix || ! $this->applies() ) {
			return;
		}
		wp_register_style( self::HANDLE, false, array(), CONSENTFUL_VERSION );
		wp_enqueue_style( self::HANDLE );
		wp_add_inline_style( self::HANDLE, $this->css() );

		wp_register_script( self::HANDLE, false, array(), CONSENTFUL_VERSION, true );
		wp_enqueue_script( self::HANDLE );
		wp_add_inline_script(
			self::HANDLE,
			'window.CONSENTFUL_DEACTIVATE = ' . wp_json_encode(
				array(
					'plugin'   => plugin_basename( CONSENTFUL_FILE ),
					'endpoint' => self::ENDPOINT,
					'version'  => CONSENTFUL_VERSION,
				)
			) . ';' . $this->js()
		);
	}

	public function render() {
		global $pagenow;
		if ( 'plugins.php' !== $pagenow || ! $this->applies() ) {
			return;
		}
		?>
		<dialog id="consentful-deactivate" class="consentful-deactivate" aria-labelledby="consentful-deactivate-title">
			<form method="dialog">
				<h2 id="consentful-deactivate-title"><?php esc_html_e( 'Quick question before you deactivate', 'consentful' ); ?></h2>
				<p><?php esc_html_e( 'Why are you deactivating Consentful? One tap is enough.', 'consentful' ); ?></p>
				<div class="consentful-deactivate__options" role="radiogroup">
					<?php foreach ( $this->reasons() as $code => $label ) : ?>
						<label class="consentful-deactivate__option">
							<input type="radio" name="consentful_reason" value="<?php echo esc_attr( $code ); ?>" />
							<span><?php echo esc_html( $label ); ?></span>
						</label>
					<?php endforeach; ?>
				</div>
				<p class="consentful-deactivate__note">
					<?php esc_html_e( 'Your answer is sent to Consentful without your site’s address or content. “Prefer not to say” sends nothing.', 'consentful' ); ?>
				</p>
				<div class="consentful-deactivate__actions">
					<button type="button" class="button" data-consentful-cancel><?php esc_html_e( 'Cancel', 'consentful' ); ?></button>
					<button type="button" class="button button-primary" data-consentful-go disabled><?php esc_html_e( 'Deactivate', 'consentful' ); ?></button>
				</div>
			</form>
		</dialog>
		<?php
	}

	private function css() {
		return '.consentful-deactivate{max-width:480px;width:calc(100% - 32px);border:0;border-radius:8px;padding:24px;box-shadow:0 10px 40px rgba(0,0,0,.25)}'
			. '.consentful-deactivate::backdrop{background:rgba(0,0,0,.45)}'
			. '.consentful-deactivate h2{margin:0 0 6px;font-size:18px}'
			. '.consentful-deactivate__options{display:grid;gap:6px;margin:14px 0}'
			. '.consentful-deactivate__option{display:flex;gap:10px;align-items:center;padding:9px 12px;border:1px solid #dcdcde;border-radius:6px;cursor:pointer}'
			. '.consentful-deactivate__option:has(input:checked){border-color:#2271b1;background:#f0f6fc}'
			. '.consentful-deactivate__option input{margin:0}'
			. '.consentful-deactivate__note{color:#646970;font-size:12px;margin:0 0 16px}'
			. '.consentful-deactivate__actions{display:flex;justify-content:flex-end;gap:8px}';
	}

	private function js() {
		return <<<'JS'
(function () {
  var cfg = window.CONSENTFUL_DEACTIVATE;
  var dialog = document.getElementById('consentful-deactivate');
  if (!cfg || !dialog || typeof dialog.showModal !== 'function') return;
  var row = document.querySelector('tr[data-plugin="' + cfg.plugin + '"]');
  var link = row && row.querySelector('.deactivate a');
  if (!link) return;
  var go = dialog.querySelector('[data-consentful-go]');
  var href = link.getAttribute('href');

  function picked() {
    var r = dialog.querySelector('input[name="consentful_reason"]:checked');
    return r ? r.value : '';
  }
  function installId() {
    try {
      var id = localStorage.getItem('consentful:install-id');
      if (id && /^[A-Za-z0-9_-]{16,128}$/.test(id)) return id;
    } catch (e) {}
    var b = new Uint8Array(16);
    crypto.getRandomValues(b);
    return 'cf_' + Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
  }
  function send(reason) {
    if (!reason || reason === 'none') return Promise.resolve();
    var body = JSON.stringify({
      installId: installId(),
      platform: 'wordpress',
      store: 'wordpress',
      version: cfg.version,
      language: navigator.language,
      events: [{ event: 'uninstall', props: { reason: reason, kind: 'deactivate' }, ts: new Date().toISOString() }]
    });
    var req = fetch(cfg.endpoint, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: body, keepalive: true }).catch(function () {});
    // Never hold up deactivation for long.
    return Promise.race([req, new Promise(function (r) { setTimeout(r, 1500); })]);
  }

  link.addEventListener('click', function (e) {
    e.preventDefault();
    dialog.querySelectorAll('input[name="consentful_reason"]').forEach(function (i) { i.checked = false; });
    go.disabled = true;
    dialog.showModal();
  });
  dialog.addEventListener('change', function () { go.disabled = !picked(); });
  dialog.querySelector('[data-consentful-cancel]').addEventListener('click', function () { dialog.close(); });
  go.addEventListener('click', function () {
    var reason = picked();
    if (!reason) return;
    go.disabled = true;
    send(reason).then(function () { window.location.href = href; });
  });
})();
JS;
	}
}
