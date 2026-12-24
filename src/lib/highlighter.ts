import { createHighlighterCoreSync } from 'shiki/core';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';
import bash from '@shikijs/langs/bash';
import powershell from '@shikijs/langs/powershell';
import bat from '@shikijs/langs/bat';
import sql from '@shikijs/langs/sql';
import java from '@shikijs/langs/java';
import xml from '@shikijs/langs/xml';
import yaml from '@shikijs/langs/yaml';
import json from '@shikijs/langs/json';
import ini from '@shikijs/langs/ini';
import javascript from '@shikijs/langs/javascript';
import typescript from '@shikijs/langs/typescript';
import rust from '@shikijs/langs/rust';
import python from '@shikijs/langs/python';
import docker from '@shikijs/langs/docker';
import diff from '@shikijs/langs/diff';
import markdown from '@shikijs/langs/markdown';
import light from '@shikijs/themes/github-light';
import dark from '@shikijs/themes/github-dark';

const highlighter = createHighlighterCoreSync({
  engine: createJavaScriptRegexEngine(),
  langs: [bash, powershell, bat, sql, java, xml, yaml, json, ini, javascript, typescript,
    rust, python, docker, diff, markdown],
  themes: [light, dark],
});

// 지원하지 않는 언어와 긴 코드는 원문으로 보여 준다.
export function highlight(code: string, language: string) {
  const lang = language.toLowerCase();
  if (code.length > 100000 || !highlighter.getLoadedLanguages().includes(lang)) return null;
  return highlighter.codeToTokens(code, {
    lang, themes: { light: 'github-light', dark: 'github-dark' }, defaultColor: false,
  }).tokens;
}
