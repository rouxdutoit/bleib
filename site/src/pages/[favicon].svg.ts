// SPDX-License-Identifier: AGPL-3.0-or-later
import type { APIRoute, GetStaticPaths } from 'astro';
import { MARK_PATH } from '../components/markPath';

export const getStaticPaths = (() => [
  { params: { favicon: 'favicon' }, props: { background: '#fff', foreground: '#000' } },
  { params: { favicon: 'favicon-dark' }, props: { background: '#191919', foreground: '#fff' } },
]) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props: { background, foreground } }) => new Response(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" rx="23" fill="${background}"/><path transform="translate(14 9) scale(.85)" fill="${foreground}" fill-rule="evenodd" d="${MARK_PATH}"/></svg>`,
  { headers: { 'Content-Type': 'image/svg+xml' } },
);
