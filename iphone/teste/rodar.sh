#!/bin/bash
# Compila o Shape, abre no simulador e roda o teste automático. Precisa de Mac com Xcode 26 ou mais novo e xcodegen.
set -euo pipefail
cd "$(dirname "$0")/.."
SAIDA="${SAIDA:-$PWD/teste/saida}"; rm -rf "$SAIDA"; mkdir -p "$SAIDA"
node scripts/telas.js --teste && npx cap sync ios
SIM=$(xcrun simctl list devices available -j | python3 -c "import json,sys; print([d['udid'] for r,v in sorted(json.load(sys.stdin)['devices'].items()) if 'iOS' in r for d in v if 'iPhone' in d['name']][-1])")
xcrun simctl boot "$SIM" || true; xcrun simctl bootstatus "$SIM" -b
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug -destination "id=$SIM" -derivedDataPath build -quiet build
xcrun simctl install "$SIM" build/Build/Products/Debug-iphonesimulator/App.app
xcrun simctl launch --terminate-running-process --stdout="$SAIDA/console.txt" --stderr="$SAIDA/console-erros.txt" "$SIM" app.shape.dieta
sleep 25; xcrun simctl io "$SIM" screenshot "$SAIDA/aberto.png"
(cd teste && xcodegen generate --quiet)
OK=0; xcodebuild test -project teste/Teste.xcodeproj -scheme Toques -destination "id=$SIM" -derivedDataPath build/teste -resultBundlePath "$SAIDA/toques.xcresult" -quiet > "$SAIDA/toques.txt" 2>&1 || OK=1
sleep 3
xcrun xcresulttool export attachments --path "$SAIDA/toques.xcresult" --output-path "$SAIDA/fotos" || true
echo "== console"; cat "$SAIDA"/console*.txt | grep -a "TESTE" | sort -u || true
echo "== toques"; tail -c 6000 "$SAIDA/toques.txt"
FALTOU=0
for t in "arquivo" "saude sem permissao" "nuvem responde" "dados voltaram do arquivo" "leitor de tabela" "camera disponivel" "lembretes marcados" "saude recebeu" "peso veio do saude" "treino veio do saude"; do
  cat "$SAIDA"/console*.txt | grep -aq "TESTE ok $t" || { echo "FALTOU: $t"; FALTOU=1; }
done
if cat "$SAIDA"/console*.txt | grep -aq "TESTE falhou"; then FALTOU=1; fi
exit $((OK || FALTOU))
