import { StreamLanguage } from '@codemirror/language';
import { shell } from '@codemirror/legacy-modes/mode/shell';
import { powerShell } from '@codemirror/legacy-modes/mode/powershell';
import { standardSQL } from '@codemirror/legacy-modes/mode/sql';
import { java } from '@codemirror/legacy-modes/mode/clike';
import { xml } from '@codemirror/legacy-modes/mode/xml';
import { yaml } from '@codemirror/legacy-modes/mode/yaml';
import { javascript, json, typescript } from '@codemirror/legacy-modes/mode/javascript';
import { properties } from '@codemirror/legacy-modes/mode/properties';
import { rust } from '@codemirror/legacy-modes/mode/rust';
import { python } from '@codemirror/legacy-modes/mode/python';
import { dockerFile } from '@codemirror/legacy-modes/mode/dockerfile';
import { diff } from '@codemirror/legacy-modes/mode/diff';
import { markdownLanguage } from '@codemirror/lang-markdown';

const languages = new Map([
  ['bash', StreamLanguage.define(shell)], ['powershell', StreamLanguage.define(powerShell)],
  ['sql', StreamLanguage.define(standardSQL)], ['java', StreamLanguage.define(java)],
  ['xml', StreamLanguage.define(xml)], ['yaml', StreamLanguage.define(yaml)],
  ['json', StreamLanguage.define(json)], ['properties', StreamLanguage.define(properties)],
  ['javascript', StreamLanguage.define(javascript)], ['typescript', StreamLanguage.define(typescript)],
  ['rust', StreamLanguage.define(rust)], ['python', StreamLanguage.define(python)],
  ['dockerfile', StreamLanguage.define(dockerFile)], ['diff', StreamLanguage.define(diff)],
  ['markdown', markdownLanguage],
]);
for (const [alias, name] of Object.entries({ shell: 'bash', sh: 'bash', zsh: 'bash', js: 'javascript',
  ts: 'typescript', yml: 'yaml', py: 'python', ps1: 'powershell', docker: 'dockerfile', ini: 'properties' })) {
  languages.set(alias, languages.get(name)!);
}

export function editorLanguage(info: string) {
  return languages.get(info.toLowerCase()) ?? null;
}
