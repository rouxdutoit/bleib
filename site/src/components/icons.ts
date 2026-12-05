/**
 * Google Material Symbols (Rounded, weight 400), bundled as inline SVG so the site makes no
 * third-party requests. Source: @material-symbols/svg-400, Apache-2.0. Only these icons ship.
 */
import lock from '@material-symbols/svg-400/rounded/lock-fill.svg?raw';
import verifiedUser from '@material-symbols/svg-400/rounded/verified_user-fill.svg?raw';
import code from '@material-symbols/svg-400/rounded/code.svg?raw';
import darkMode from '@material-symbols/svg-400/rounded/dark_mode-fill.svg?raw';
import lightMode from '@material-symbols/svg-400/rounded/light_mode-fill.svg?raw';
import fingerprint from '@material-symbols/svg-400/rounded/fingerprint.svg?raw';
import chevronRight from '@material-symbols/svg-400/rounded/chevron_right.svg?raw';
import mail from '@material-symbols/svg-400/rounded/mail.svg?raw';
import translate from '@material-symbols/svg-400/rounded/translate.svg?raw';
import close from '@material-symbols/svg-400/rounded/close.svg?raw';
import send from '@material-symbols/svg-400/rounded/send-fill.svg?raw';
import arrowUpward from '@material-symbols/svg-400/rounded/arrow_upward.svg?raw';
import sync from '@material-symbols/svg-400/rounded/sync.svg?raw';
import replay from '@material-symbols/svg-400/rounded/replay.svg?raw';
import airlineSeat from '@material-symbols/svg-400/rounded/airline_seat_recline_normal-fill.svg?raw';
import eco from '@material-symbols/svg-400/rounded/eco-fill.svg?raw';
import group from '@material-symbols/svg-400/rounded/group-fill.svg?raw';
import backHand from '@material-symbols/svg-400/rounded/back_hand-fill.svg?raw';
import restaurant from '@material-symbols/svg-400/rounded/restaurant-fill.svg?raw';
import contentCopy from '@material-symbols/svg-400/rounded/content_copy.svg?raw';
import train from '@material-symbols/svg-400/rounded/train-fill.svg?raw';
import directions_run from '@material-symbols/svg-400/rounded/directions_run.svg?raw';
import straighten from '@material-symbols/svg-400/rounded/straighten-fill.svg?raw';
import language from '@material-symbols/svg-400/rounded/language.svg?raw';
import menuBook from '@material-symbols/svg-400/rounded/menu_book-fill.svg?raw';
import ticket from '@material-symbols/svg-400/rounded/confirmation_number-fill.svg?raw';
import quiet from '@material-symbols/svg-400/rounded/volume_off-fill.svg?raw';
import shortText from '@material-symbols/svg-400/rounded/short_text.svg?raw';
import ecgHeart from '@material-symbols/svg-400/rounded/ecg_heart-fill.svg?raw';
import twilight from '@material-symbols/svg-400/rounded/wb_twilight-fill.svg?raw';
import key from '@material-symbols/svg-400/rounded/key-fill.svg?raw';
import person from '@material-symbols/svg-400/rounded/person-fill.svg?raw';
import badge from '@material-symbols/svg-400/rounded/badge-fill.svg?raw';
import passkey from '@material-symbols/svg-400/rounded/passkey-fill.svg?raw';
import backupRestore from '@material-symbols/svg-400/rounded/settings_backup_restore-fill.svg?raw';
// Outline symbols for the menu drawer's rows.
import lightbulb from '@material-symbols/svg-400/rounded/lightbulb.svg?raw';
import route from '@material-symbols/svg-400/rounded/route.svg?raw';
import shield from '@material-symbols/svg-400/rounded/shield.svg?raw';
import terminal from '@material-symbols/svg-400/rounded/terminal.svg?raw';
import sell from '@material-symbols/svg-400/rounded/sell.svg?raw';

// The check is weight 700 (Material Symbols Rounded, Apache-2.0) so it stays legible inside small filled circles; it's
// the only 700 symbol, so it lives here rather than in a second package.
const check = '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 -960 960 960"><path d="m378-358 350-349q14-14 34-14t34 14q14 14 14 34t-14 34L412-256q-14 14-34 14t-34-14L164-436q-14-14-14-34t14-34q14-14 34-14t34 14l146 146Z"/></svg>';

const raw = {
  lock,
  check,
  verified_user: verifiedUser,
  code,
  dark_mode: darkMode,
  light_mode: lightMode,
  fingerprint,
  chevron_right: chevronRight,
  mail,
  translate,
  close,
  send,
  arrow_upward: arrowUpward,
  sync,
  replay,
  directions_run,
  train,
  straighten,
  language,
  menu_book: menuBook,
  short_text: shortText,
  airline_seat: airlineSeat,
  ticket,
  volume_off: quiet,
  eco,
  group,
  back_hand: backHand,
  restaurant,
  content_copy: contentCopy,
  ecg_heart: ecgHeart,
  wb_twilight: twilight,
  key,
  person,
  badge,
  passkey,
  settings_backup_restore: backupRestore,
  lightbulb,
  route,
  shield,
  terminal,
  sell,
} as const;

export type IconName = keyof typeof raw;

/** Returns the symbol as an inline SVG string that inherits colour and takes its size from CSS. */
export function icon(name: IconName, cls = 'g'): string {
  return raw[name]
    .replace(/\s(width|height)="[^"]*"/g, '')
    .replace('<svg ', `<svg class="${cls}" aria-hidden="true" focusable="false" fill="currentColor" `);
}
