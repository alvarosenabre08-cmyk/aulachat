import { Fragment } from 'react';

/* Formato de texto estilo Discord:
   **negrita**  *cursiva*  __subrayado__  ~~tachado~~  `código`  ```bloque```
   ||spoiler||  > cita  enlaces  @menciones  */

const IMG_URL = /^https?:\/\/\S+\.(gif|png|jpe?g|webp)(\?\S*)?$/i;
const GIF_HOST = /^https:\/\/(media\d*\.giphy\.com|i\.giphy\.com|media\.tenor\.com)\//i;

export const isImageUrl = (s) => IMG_URL.test(s) || GIF_HOST.test(s);

const RULES = [
  ['code', /`([^`\n]+)`/],
  ['bold', /\*\*([\s\S]+?)\*\*/],
  ['underline', /__([\s\S]+?)__/],
  ['italic', /\*([^*\n]+)\*|(?<![\w])_([^_\n]+)_(?![\w])/],
  ['strike', /~~([\s\S]+?)~~/],
  ['spoiler', /\|\|([\s\S]+?)\|\|/],
  ['url', /https?:\/\/[^\s<]+[^\s<.,:;"')\]!?]/],
  ['mention', /@/],
];

function Spoiler({ children }) {
  return (
    <span className="spoiler" onClick={(e) => e.currentTarget.classList.add('shown')} title="Spoiler: haz clic para verlo">
      {children}
    </span>
  );
}

function matchMention(text, at, ctx) {
  const rest = text.slice(at + 1).toLowerCase();
  if (rest.startsWith('everyone')) return { len: 9, label: '@everyone', everyone: true };
  const name = (ctx.names || []).find((n) => n && rest.startsWith(n.toLowerCase()));
  if (name) return { len: name.length + 1, label: `@${name}`, name };
  return null;
}

let k = 0;
function inline(text, ctx) {
  if (!text) return [];
  let best = null;
  for (const [type, re] of RULES) {
    const m = re.exec(text);
    if (m && (!best || m.index < best.m.index)) best = { type, m };
  }
  if (!best) return [text];
  const { type, m } = best;
  const before = text.slice(0, m.index);
  let after = text.slice(m.index + m[0].length);
  let node;
  switch (type) {
    case 'code': node = <code key={k++} className="inline-code">{m[1]}</code>; break;
    case 'bold': node = <strong key={k++}>{inline(m[1], ctx)}</strong>; break;
    case 'underline': node = <u key={k++}>{inline(m[1], ctx)}</u>; break;
    case 'italic': node = <em key={k++}>{inline(m[1] ?? m[2], ctx)}</em>; break;
    case 'strike': node = <s key={k++}>{inline(m[1], ctx)}</s>; break;
    case 'spoiler': node = <Spoiler key={k++}>{inline(m[1], ctx)}</Spoiler>; break;
    case 'url': node = <a key={k++} href={m[0]} target="_blank" rel="noreferrer noopener">{m[0]}</a>; break;
    case 'mention': {
      const men = matchMention(text, m.index, ctx);
      if (!men) { node = '@'; break; }
      after = text.slice(m.index + men.len);
      const me = men.everyone || men.name.toLowerCase() === (ctx.me || '').toLowerCase();
      node = <span key={k++} className={`mention ${me ? 'me' : ''}`}>{men.label}</span>;
      break;
    }
    default: node = m[0];
  }
  return [before, node, ...inline(after, ctx)];
}

function block(text, ctx) {
  // citas: líneas que empiezan por "> "
  const lines = text.split('\n');
  const out = [];
  let quote = [];
  const flush = () => {
    if (quote.length) out.push(<blockquote key={k++}>{inline(quote.join('\n'), ctx)}</blockquote>);
    quote = [];
  };
  let normal = [];
  const flushNormal = () => {
    if (normal.length) out.push(<Fragment key={k++}>{inline(normal.join('\n'), ctx)}</Fragment>);
    normal = [];
  };
  for (const line of lines) {
    const h = line.match(/^(#{1,3}) (.+)/);
    const li = line.match(/^\s*[-*] (.+)/);
    if (line.startsWith('> ')) { flushNormal(); quote.push(line.slice(2)); }
    else if (h) { flush(); flushNormal(); const H = `h${h[1].length + 2}`; out.push(<H key={k++} className="md-h">{inline(h[2], ctx)}</H>); }
    else if (li) { flush(); flushNormal(); out.push(<div key={k++} className="md-li">• {inline(li[1], ctx)}</div>); }
    else { flush(); normal.push(line); }
  }
  flush(); flushNormal();
  return out;
}

export function Markdown({ text, ctx }) {
  const parts = text.split(/```(?:([a-z0-9+#-]*)\n)?([\s\S]*?)```/i);
  // split con 2 grupos: [texto, lang, código, texto, lang, código, ...]
  const out = [];
  for (let i = 0; i < parts.length; i += 3) {
    if (parts[i]) out.push(<Fragment key={k++}>{block(parts[i].replace(/^\n|\n$/g, ''), ctx)}</Fragment>);
    if (i + 2 < parts.length) {
      out.push(
        <pre key={k++} className="code-block">
          {parts[i + 1] && <span className="code-lang">{parts[i + 1]}</span>}
          <code>{parts[i + 2].replace(/\n$/, '')}</code>
        </pre>,
      );
    }
  }
  return <>{out}</>;
}

// Enlaces de YouTube → id del vídeo (para incrustarlo)
export function youtubeId(text) {
  const m = text && text.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([\w-]{11})/);
  return m ? m[1] : null;
}

export function mentionsMe(text, me) {
  if (!text) return false;
  const t = text.toLowerCase();
  return t.includes('@everyone') || t.includes(`@${me.toLowerCase()}`);
}
