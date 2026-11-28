/**
 * Google Material Symbols (Rounded, weight 400), bundled as inline SVG so the site makes no
 * third-party requests. Source: @material-symbols/svg-400, Apache-2.0. Only these icons ship.
 */
import person from '@material-symbols/svg-400/rounded/person-fill.svg?raw';
import flight from '@material-symbols/svg-400/rounded/flight-fill.svg?raw';
import work from '@material-symbols/svg-400/rounded/work-fill.svg?raw';
import favorite from '@material-symbols/svg-400/rounded/favorite-fill.svg?raw';
import lock from '@material-symbols/svg-400/rounded/lock-fill.svg?raw';
// The check uses weight 700 so it stays legible inside small filled circles.
import check from '@material-symbols/svg-700/rounded/check.svg?raw';
import remove from '@material-symbols/svg-700/rounded/remove.svg?raw';
import verifiedUser from '@material-symbols/svg-400/rounded/verified_user-fill.svg?raw';
import code from '@material-symbols/svg-400/rounded/code.svg?raw';
import arrowOutward from '@material-symbols/svg-400/rounded/arrow_outward.svg?raw';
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
import airlineSeat from '@material-symbols/svg-400/rounded/airline_seat_recline_normal-fill.svg?raw';
import eco from '@material-symbols/svg-400/rounded/eco-fill.svg?raw';
import locationOn from '@material-symbols/svg-400/rounded/location_on-fill.svg?raw';
import group from '@material-symbols/svg-400/rounded/group-fill.svg?raw';
import chatBubble from '@material-symbols/svg-400/rounded/chat_bubble-fill.svg?raw';
import backHand from '@material-symbols/svg-400/rounded/back_hand-fill.svg?raw';
import restaurant from '@material-symbols/svg-400/rounded/restaurant-fill.svg?raw';
import luggage from '@material-symbols/svg-400/rounded/luggage-fill.svg?raw';
import contentCopy from '@material-symbols/svg-400/rounded/content_copy.svg?raw';
import download from '@material-symbols/svg-400/rounded/download.svg?raw';
import familyRestroom from '@material-symbols/svg-400/rounded/family_restroom-fill.svg?raw';
import pets from '@material-symbols/svg-400/rounded/pets-fill.svg?raw';
import savings from '@material-symbols/svg-400/rounded/savings-fill.svg?raw';
import straighten from '@material-symbols/svg-400/rounded/straighten-fill.svg?raw';
import language from '@material-symbols/svg-400/rounded/language.svg?raw';
import menuBook from '@material-symbols/svg-400/rounded/menu_book-fill.svg?raw';
import localFlorist from '@material-symbols/svg-400/rounded/local_florist-fill.svg?raw';
import euro from '@material-symbols/svg-400/rounded/euro.svg?raw';
import musicNote from '@material-symbols/svg-400/rounded/music_note-fill.svg?raw';
import home from '@material-symbols/svg-400/rounded/home-fill.svg?raw';
import shortText from '@material-symbols/svg-400/rounded/short_text.svg?raw';

const raw = {
  person,
  flight,
  work,
  favorite,
  lock,
  check,
  remove,
  verified_user: verifiedUser,
  code,
  arrow_outward: arrowOutward,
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
  download,
  family_restroom: familyRestroom,
  pets,
  savings,
  straighten,
  language,
  menu_book: menuBook,
  local_florist: localFlorist,
  euro,
  music_note: musicNote,
  home,
  short_text: shortText,
  airline_seat: airlineSeat,
  eco,
  location_on: locationOn,
  group,
  chat_bubble: chatBubble,
  back_hand: backHand,
  restaurant,
  luggage,
  content_copy: contentCopy,
} as const;

export type IconName = keyof typeof raw;

/** Returns the symbol as an inline SVG string that inherits colour and takes its size from CSS. */
export function icon(name: IconName, cls = 'g'): string {
  return raw[name]
    .replace(/\s(width|height)="[^"]*"/g, '')
    .replace('<svg ', `<svg class="${cls}" aria-hidden="true" focusable="false" fill="currentColor" `);
}
