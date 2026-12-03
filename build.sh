#!/bin/sh
# Assemble index.html from the three parts (plain text splice, no bundler)
cd "$(dirname "$0")/src"
python3 - <<'PY'
s=open('app.part.html').read()
s=s.replace('/*@@DATA@@*/',open('data.part.js').read()).replace('/*@@ENGINE@@*/',open('engine.part.js').read().replace("if (typeof module !== 'undefined')","if (typeof module !== 'undefined' && typeof window === 'undefined')"))
open('../index.html','w').write(s)
PY
