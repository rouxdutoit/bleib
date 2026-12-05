# Browser extension release checklist

Track acceptance against the exact candidate commit and store package hashes. Keep provider credentials and recovery files outside the repository.

Use the [engineering workflow](engineering-workflow.md) for independent review, evidence, approval and post-release verification. This checklist covers the browser extension and its store-specific requirements.

## Before distributing the pilot

- [ ] **Build** Record the candidate commit, the package and source ZIP hashes, and the results of `npm --prefix extension run package` and `npm --prefix extension run test:package`. Check the regenerated token reference on the integrated candidate and rerun type, unit and offline browser checks.
- [ ] **Founder** Give participants the keyed Chrome pilot ZIP and the [English pilot kit](pilot/en.md) or [German pilot kit](pilot/de.md). Use temporary Firefox only for supervised tests until a signed pilot archive is available.
- [ ] **Founder** Decide whether to run the voluntary draft study. Use the questions in the pilot kit and agree on a private intake channel, access and retention before taking excerpts.
- [ ] **Founder** Recruit 20 people across English and German who use at least two supported AIs. Record the week 1, 2 and 4 interviews by participant code in the [pilot results](pilot/results.md). The pilot targets are 12 of 20 preferring the result and 8 of 20 using bleib unprompted in week two.

## Before store review

- [ ] **Founder** Confirm support@bleib.dev receives mail (send a test) before submitting.
- [ ] **Founder** Coordinate with Claude to integrate AX/AY, Granite, release, MCP and the separate review as applicable. Review the candidate and have the agreed release changes merged to `main`.
- [ ] **Build** Set the public version and changelog after the pilot. Rebuild the store archives and the matching AMO source ZIP from the final candidate commit. Reproduce the unsigned XPI from the source ZIP and record its hash. Refresh the artwork if the shipped UI changed.
- [ ] **Build** Compare the final manifest, runtime behavior and listing disclosures after integration, including the picker and any changed permissions. Check that the English and German extension privacy pages are live and describe the shipped behavior. [English](https://bleib.dev/privacy/app/) · [German](https://bleib.dev/de/datenschutz/app/).
- [ ] **Founder** Sign in to the Chrome Web Store Developer Dashboard and Mozilla Add-on Developer Hub. Complete their registration, verification and agreements as required. Create the store items after approval to proceed. Keep the Chrome signing identity with the same dashboard item and the Firefox ID at `bleib@bleib.dev`. Use each store’s signing process and record the signed artefacts.
- [ ] **Founder** Prepare a Hidden Edge pilot in Partner Center using the [Edge submission sheet](../extension/store/edge/EDGE-SUBMISSION.md). Upload the shared MV3 store archive and both locales. Include the local AI app disclosure on the live app privacy pages.
- [ ] **Founder** Provide dedicated test accounts for the real ChatGPT, Claude and Gemini sites via a private channel. Supply reviewer access through private reviewer notes where needed. Run live provider checks only in a separately scheduled compatibility session.
- [ ] **Build** Test on all three real provider sites with those accounts during the scheduled session. Check site permissions. On each provider, test first Add, the Always Add offer on the next eligible ask after two confirmed one-time insertions, a later relevant automatic draft, and manual Add when the account cannot be verified. Test sensitive consent, save (no card on the page; Undo in Activity and the toolbar popup), before-you-send, provider Memory off guidance, import and the receipt. In the default Quiet mode, confirm the page shows only permission asks and prompts the person must act on, such as Press Send, an import step, the credential check or an unsent draft. Confirm Send stays in the person's control, except for bleib's own import request, which Continue authorizes.
- [ ] **Founder** Sign off on the final security review against this exact build. Resolve release-blocking findings with the build owner, including receipt-before-disclosure, optional host access, local storage and import boundaries, supply chain, and safe recovery.

## Signed acceptance

- [ ] **Founder** Obtain signed test packages before public release. Use Chrome’s **Private** visibility for trusted testers on the intended store item and wait for store review. On AMO, choose **On your own** for the signed Firefox test archive and attach its source ZIP. Keep the first public version above any version already uploaded. [Chrome distribution](https://developer.chrome.com/docs/webstore/cws-dashboard-distribution) · [Firefox submission flow](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/).
- [ ] **Build** Verify signed Chrome and Firefox installation and update on supported desktop systems. Check the actual Chrome item ID and migrate a backed-up pilot wallet into the signed profile with both files.
- [ ] **Build** Install the certified Edge pilot, record its assigned extension ID, and verify **Connect an app** and its native host on the target systems with that ID.
- [ ] **Founder** Test signed Chrome and Firefox with a real passkey manager or security key. Check the saved site name bleib.dev, permission denial, create, lock, unlock, restart, pilot migration, and passphrase fallback. Record the OS, browser, authenticator, PRF support and extension ID.
- [ ] **Founder** In signed Firefox, enable **Always ask you where to save files**. Complete both native **Save As** dialogs from Protect your bleib. Confirm cancellation leaves the wallet usable and both verified files restore in a fresh profile.
- [ ] **Founder** Test keyboard-only use and assistive technology on target systems (VoiceOver with macOS and NVDA with Windows or Orca with Linux). Check setup and dialogs, focus return, chat cards and Send clearance, live feedback, backup and restore. Check English and German, light and dark, both desktop sizes and 360 px, zoom, reduced motion and forced colours.
- [ ] **Build** Record the signed acceptance and security evidence. Confirm that the uploaded archives, version and hashes correspond to the accepted commit.

## Public release

- [ ] **Founder** Fill the dashboards from [Chrome’s submission sheet](../extension/CHROMEWEBSTORE.md) and [Firefox’s review notes](../extension/store/AMO-SOURCE.md). Choose desktop platforms and add both locales. In Chrome, switch to Public and use deferred publishing when submitting for review. In AMO, attach the matching source ZIP and click **Submit Version** when ready to go live, since the listing can become public after validation. [Chrome publication](https://developer.chrome.com/docs/webstore/publish) · [AMO listed submissions](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/).
- [ ] **Founder** Publish the approved Chrome listing, verify both public installs and replace the pilot store-link placeholders. Confirm the linked policy is reachable.
