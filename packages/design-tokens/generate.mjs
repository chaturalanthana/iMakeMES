import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)));
const tokens = JSON.parse(readFileSync(path.join(root, 'tokens.json'), 'utf8'));
const stylesPath = path.resolve(root, '../ui/src/styles.css');
const styles = readFileSync(stylesPath, 'utf8');
const theme = `@theme {
  --font-sans: ${tokens.fontSans};
  --color-bg: ${tokens.color.bg};
  --color-surface: ${tokens.color.surface};
  --color-ink: ${tokens.color.ink};
  --color-muted: ${tokens.color.muted};
  --color-line: ${tokens.color.line};
  --color-brand: ${tokens.color.brand};
  --color-brand-hover: ${tokens.color.brandHover};
  --color-brand-strong: ${tokens.color.brandStrong};
  --color-brand-fg: ${tokens.color.brandFg};
  --color-accent: ${tokens.color.accent};
  --color-accent-hover: #1d4ed8;
  --color-accent-fg: #ffffff;
  --color-draft: #334155;
  --color-draft-hover: #1e293b;
  --color-draft-fg: #ffffff;
  --color-danger: ${tokens.color.danger};
  --color-danger-hover: #b91c1c;
  --color-success: ${tokens.color.success};
  --color-warning: ${tokens.color.warning};`;
if (!styles.includes('/* TOKEN_START */')) {
  const next = styles.replace('@theme {', '/* TOKEN_START */\n@theme {');
  const end = next.indexOf('--color-warning:');
  const lineEnd = next.indexOf('\n', end);
  const injected = `${next.slice(0, lineEnd)}\n  /* TOKEN_END */${next.slice(lineEnd)}`;
  writeFileSync(stylesPath, injected);
}
const current = readFileSync(stylesPath, 'utf8');
const updated = current.replace(/\/\* TOKEN_START \*\/[\s\S]*?\/\* TOKEN_END \*\//, `/* TOKEN_START */\n${theme}\n  /* TOKEN_END */`);
writeFileSync(stylesPath, updated);

const kotlin = `package com.imake.mes.ui.theme

import androidx.compose.ui.graphics.Color

/** Generated from packages/design-tokens/tokens.json. Do not edit. */
object IMakeTokens {
    val Bg = Color(0xFF${tokens.color.bg.slice(1).toUpperCase()})
    val Surface = Color(0xFF${tokens.color.surface.slice(1).toUpperCase()})
    val Ink = Color(0xFF${tokens.color.ink.slice(1).toUpperCase()})
    val Muted = Color(0xFF${tokens.color.muted.slice(1).toUpperCase()})
    val Line = Color(0xFF${tokens.color.line.slice(1).toUpperCase()})
    val Brand = Color(0xFF${tokens.color.brand.slice(1).toUpperCase()})
    val BrandHover = Color(0xFF${tokens.color.brandHover.slice(1).toUpperCase()})
    val Accent = Color(0xFF${tokens.color.accent.slice(1).toUpperCase()})
    val Danger = Color(0xFF${tokens.color.danger.slice(1).toUpperCase()})
    val Warning = Color(0xFF${tokens.color.warning.slice(1).toUpperCase()})
}
`;
const kotlinPath = path.resolve(root, '../../mobile/app/src/main/java/com/imake/mes/ui/theme/IMakeTokens.kt');
mkdirSync(path.dirname(kotlinPath), { recursive: true });
writeFileSync(kotlinPath, kotlin);
console.log('tokens generated');
