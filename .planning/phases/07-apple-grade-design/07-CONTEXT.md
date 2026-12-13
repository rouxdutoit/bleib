# Phase 7 context

> **Note, 4 December 2026:** on the tested Gemini /app route, bleib could not verify the recipient, so Add stayed manual. Under [founder decision 9](../../PROJECT.md#key-decisions), verify **Always Add** separately on a supported route with corroborated account signals.

Apply public macOS 27 guidance to the desktop extension and shared desktop owner renderer. Review at 1280 × 800 and 1440 × 900, with a 360 px accessibility and reflow check. The November 25, 2026 landing-page audit supplies vocabulary and product behavior. The [design system](../../../docs/design/bleib-hig.md) records the sources and component decisions.

- Use neutral glass for transient controls and stable surfaces for reading. Keep the monochrome bleib mark and a visible tick on completion.
- Start in the device language and use a menu in Settings to change it.
- Present separate saves for the encrypted backup and recovery kit. Ask the person to confirm after both downloads finish. Chrome offers passkey-first when its capability check finds a viable route, with a passphrase and restore in Other Options. Firefox opens directly at passphrase setup.
- Preserve exact previews, all current proof requirements, provider permissions and the receipt-before-release boundary.
- Verify picker options, PRF and second-device passkey behavior on signed Chrome installations during release acceptance. Qualify a dedicated web relying party separately if Firefox passkeys are added. Check signed installation and assistive technology on the target operating systems.

Run AK uses one shared component library and design file. The founder excluded Apple Design Resources assets and kit extraction. Use measured public Apple web values where available and document derived values in the spec. Native window chrome, optical glass and system authentication remain separate platform acceptance checks.

Run AL reviews the owner renderer against public macOS System Settings and Passwords. Use bare, distinct symbols for owner commands, text-aligned row dividers, external group headings, filled selection, single-action Settings sheets, and a full-width content pane with a separate form limit. Keep the AK screenshots as the comparison baseline.

Run AN uses the approved bleib.dev capsule for push buttons across the extension, desktop owner and chat surfaces. Keep the site’s medium label, colour and press behaviour. Align 14 px button glyphs to the label’s optical centre. Use the shared macOS patterns for navigation, list rows and menus.

Run AP keeps setup through backup and recovery, then opens with a provider import. The tour teaches drafting, reviewing and using imported memories. Provider replies enter review through the person's Copy and Paste or a file choice. Remaining preferences are offered once after the tour. [Run notes](../../../docs/design/ap-onboarding.md).

Run AT keeps the extension-origin passkey RP. Record the virtual-authenticator and Chrome profile-store observations separately, and leave any web RP change for a founder decision after a signed physical-manager check.

Run AU uses native horizontal scrolling with edge fades for the category pills. Keep the popup's provider route in the existing action list and put import review guidance in the sheet subtitle. Measure settled idle memory as the median of three matched Linux browser runs, with layout audits and synthetic Argon2 calibration in separate browser profiles. Production passphrase proofs still use the short-lived proof worker.

Run AX applies the founder-reviewed desktop blueprints. Use the website’s BleibCard for feedback, with Undo on the affected pill, and the desktop-sized switch in the site’s style. The separate in-chat manual picker and its narrow no-room trigger, a receipt disposition for draft Undo, and a migration from historical short titles remain open. The existing Fill route, committed receipt and stored title stay available. [AX verification](../../../docs/design/ax-verification.md)

Run AZ keeps Granite in the optional Chrome package behind Smarter suggestions. Apply the sealed thresholds after selecting eligible memories and keep Granite scores out of automatic sharing. After the parallel AY work integrates, rerun the combined demo and task-rule checks. [Run AZ verification](07-AZ-VERIFICATION.md).

## Native provider compatibility follow-up — 1 December 2026

The signed-in Gemini check on the unscoped `/app` route remained manual-only: account observation was ineligible at document startup and the route lacked the account hint required for corroboration. Manual Add worked; live Always Add enrollment remains unverified. Investigate provider-native scoped routes and the account-observation lifecycle while preserving stable-identity checks and the manual fallback. Late content reinjection is not identity proof.

ChatGPT's live clickthrough was blocked by a human-verification screen before any message. Its cause is unconfirmed; qualify that native route after normal owner verification, without bypasses or repeated automated retries. The clickthrough report records the screen, build/profile, preceding actions, attempted sends and coverage limits. [Report and evidence](../../../../bleib-codex-next/spike/clickthrough-2026-12-01-report.md).

## 13 December friction audit

- Row 21 retains manual Add when bleib cannot verify an account or workspace. Two different accounts can both lack markers. Revisit automatic adding on those routes when the provider supplies an independently verifiable recipient signal. Evaluate live marker coverage in the separately scheduled provider watcher.
- Row 26 retains Firefox’s extension-owned Private Share and Save window. Revisit in-page approval when Firefox can prove full visibility of the extension-owned control and the frame pairing can be qualified.
