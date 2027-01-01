from pathlib import Path
import subprocess,shlex
root=Path(__file__).resolve().parents[1]
gate=root/'scripts/check-edition-release.mjs'
for repo in [root,root.parent/'hospital-continuation',root.parent/'release-source-3178']:
 def git(*args):
  return subprocess.check_output(['git','-C',str(repo),*args],text=True).strip()
 hook=Path(git('rev-parse','--path-format=absolute','--git-path','hooks/pre-push'))
 if hook.exists() and not hook.read_bytes().startswith(b'#!/bin/sh\n# Dynamax local checks\n'):
  raise SystemExit('Existing hook needs manual integration: '+str(hook))
 hook.write_text("""#!/bin/sh
# Dynamax local checks
set -eu
while read -r ref sha target old; do
 case "$sha" in 0000000000000000000000000000000000000000) continue;; esac
 test "$(git rev-parse "$sha^{commit}")" = "$(git rev-parse HEAD)" || { echo 'Check out the release commit before publishing.' >&2; exit 1; }
 git diff --quiet HEAD -- functions js tests modules scripts || { echo 'Commit release changes before publishing.' >&2; exit 1; }
done
exec node """+shlex.quote(gate.as_posix())+'\n',encoding='utf8',newline='\n')
 hook.chmod(0o755)
 print('Installed',hook)
