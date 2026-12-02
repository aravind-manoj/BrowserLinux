import type { KernelHandle } from 'unkernel/web';
import type { AppListing } from '@/lib/vm-protocol';

export interface DesktopApp extends AppListing {
  command?: [program: string, ...args: string[]];
  cwd?: string;
}

export const terminalApp: DesktopApp = { id: 'terminal', name: 'Terminal', kind: 'terminal' };

// Enumerate the guest's application directories in XDG precedence order.
const listDesktopFiles = `
IFS=: read -r -a data_dirs <<< "\${XDG_DATA_DIRS:-/usr/local/share:/usr/share}"
for data_dir in "\${XDG_DATA_HOME:-$HOME/.local/share}" "\${data_dirs[@]}"; do
  directory="$data_dir/applications"
  [ -d "$directory" ] || continue
  while IFS= read -r -d '' file; do
    printf '%s\\0%s\\0' "\${file#"$directory"/}" "$file"
    cat -- "$file"
    printf '\\0'
  done < <(find "$directory" -name '*.desktop' -size -128k \\( -type f -o -type l \\) -print0)
done
`;

function desktopEntry(contents: string) {
  const fields = new Map<string, string>();
  let inEntry = false;
  for (const line of contents.split(/\r?\n/)) {
    if (line.startsWith('[')) inEntry = line.trim() === '[Desktop Entry]';
    if (!inEntry || line.startsWith('#')) continue;
    const equals = line.indexOf('=');
    if (equals > 0) fields.set(line.slice(0, equals).trim(), line.slice(equals + 1).trim());
  }
  return fields;
}

function unescapeValue(value: string) {
  const escapes: Record<string, string> = { s: ' ', n: '\n', t: '\t', r: '\r', '\\': '\\' };
  return value.replace(/\\([sntr\\])/g, (_, key: string) => escapes[key] ?? key);
}

function executableArgs(exec: string, icon: string, name: string, path: string) {
  const args: string[] = [];
  let token = '';
  let quoted = false;
  let escaped = false;
  let present = false;
  for (const char of unescapeValue(exec)) {
    if (escaped) {
      token += char;
      escaped = false;
    } else if (char === '\\') {
      escaped = true;
    } else if (char === '"') {
      quoted = !quoted;
      present = true;
    } else if (!quoted && /\s/.test(char)) {
      if (present) args.push(token);
      token = '';
      present = false;
    } else {
      token += char;
      present = true;
    }
  }
  if (quoted || escaped) return [];
  if (present) args.push(token);

  const substitutions: Record<string, string> = { '%': '%', c: name, k: path };
  return args.flatMap((arg) => {
    if (arg === '%i') return icon ? ['--icon', icon] : [];
    if (/^%[fFuUdDnNickvm]$/.test(arg) && arg !== '%c' && arg !== '%k') return [];
    return [arg.replace(/%([%a-z])/gi, (_, code: string) => substitutions[code] ?? '')];
  });
}

export async function listApps(vm: KernelHandle): Promise<DesktopApp[]> {
  const { stdout } = await vm.exec('/bin/bash', ['-c', listDesktopFiles]);
  const files = stdout.split('\0');
  const seen = new Set<string>();
  const apps = [terminalApp];
  for (let i = 0; i + 2 < files.length; i += 3) {
    const id = files[i]!.replaceAll('/', '-');
    if (seen.has(id)) continue;
    seen.add(id);

    const fields = desktopEntry(files[i + 2]!);
    if (fields.get('Type') !== 'Application' || fields.get('Hidden') === 'true' || fields.get('NoDisplay') === 'true') continue;
    const name = unescapeValue(fields.get('Name') ?? '');
    const exec = fields.get('Exec');
    if (!name || !exec) continue;
    const [program, ...args] = executableArgs(exec, fields.get('Icon') ?? '', name, files[i + 1]!);
    if (!program) continue;

    apps.push({
      id,
      name,
      description: unescapeValue(fields.get('Comment') ?? ''),
      kind: fields.get('Terminal') === 'true' ? 'terminal' : 'graphical',
      command: [program, ...args],
      cwd: fields.has('Path') ? unescapeValue(fields.get('Path')!) : undefined,
    });
  }
  return [terminalApp, ...apps.slice(1).sort((a, b) => a.name.localeCompare(b.name))];
}
