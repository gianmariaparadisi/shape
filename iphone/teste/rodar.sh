#!/bin/bash
# Teste do aplicativo no simulador. Precisa de Mac com Xcode 26 ou mais novo e xcodegen.
# Uso: teste/rodar.sh (tudo) ou teste/rodar.sh compilar|abrir|tocar|conferir (uma parte, na ordem)
set -euo pipefail
cd "$(dirname "$0")/.."
SAIDA="$PWD/teste/saida"; mkdir -p "$SAIDA"
hora() { echo "[$(date +%H:%M:%S)] $*"; }
sim() {
  [ -s "$SAIDA/sim" ] || xcrun simctl list devices available -j | python3 -c "import json,sys; print([d['udid'] for r,v in sorted(json.load(sys.stdin)['devices'].items()) if 'iOS' in r for d in v if 'iPhone' in d['name']][-1])" > "$SAIDA/sim"
  cat "$SAIDA/sim"
}
compilar() {
  rm -f "$SAIDA/sim"; node scripts/telas.js --teste; npx cap sync ios
  hora "compilando"
  xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug -destination "generic/platform=iOS Simulator" ARCHS="$(uname -m)" -derivedDataPath build -quiet build
  (cd teste && xcodegen generate --quiet)
  hora "compilando os toques"
  xcodebuild build-for-testing -project teste/Teste.xcodeproj -scheme Toques -destination "generic/platform=iOS Simulator" ARCHS="$(uname -m)" -derivedDataPath build/teste -quiet
  hora "compilado"
}
abrir() {
  S=$(sim); hora "ligando o simulador $S"
  xcrun simctl boot "$S" || true; xcrun simctl bootstatus "$S" -b
  hora "instalando"
  xcrun simctl install "$S" build/Build/Products/Debug-iphonesimulator/App.app
  xcrun simctl launch --terminate-running-process --stdout="$SAIDA/console.txt" --stderr="$SAIDA/console-erros.txt" "$S" app.shape.dieta
  # espera o teste automático chegar ao fim da primeira parte
  for _ in $(seq 200); do grep -aq "TESTE.* leitor de tabela" "$SAIDA"/console*.txt 2>/dev/null && break; sleep 3; done
  xcrun simctl io "$S" screenshot "$SAIDA/aberto.png"
  # nada de saúde no backup do iCloud
  D=$(xcrun simctl get_app_container "$S" app.shape.dieta data)
  for f in "Library/Application Support/shape.json" "Library/WebKit"; do
    if xattr "$D/$f" | grep -q com.apple.metadata:com_apple_backup_excludeItem; then echo "TESTE ok fora do backup $f"; else echo "TESTE falhou fora do backup $f"; fi
  done | tee "$SAIDA/console-backup.txt"
  hora "aberto"; grep -ah "TESTE" "$SAIDA"/console*.txt || true
}
tocar() {
  S=$(sim)
  # o simulador do GitHub é lento, e abrir o app vizinho passava do tempo do Xcode (01/01/2027, duas vezes): ele já entra
  # instalado, e o app sai da frente, vivo, para não gastar o processador desenhando (o console dele ainda é lido no fim)
  xcrun simctl install "$S" build/teste/Build/Products/Debug-iphonesimulator/Vizinho.app
  xcrun simctl launch "$S" com.apple.Preferences || true; sleep 15
  # segunda tentativa só se o Xcode nem conseguiu começar o teste; teste que começou e falhou não se repete
  for vez in 1 2; do
    hora "tocando ($vez)"; rm -rf "$SAIDA/toques.xcresult"; R=0
    # a cada minuto, em que toque está: se a etapa estourar o tempo, o registro mostra onde parou
    ( while sleep 60; do hora "$(grep -aE '^ +t = ' "$SAIDA/toques.txt" 2>/dev/null | tail -2 | cut -c1-260)"; done ) & VIGIA=$!
    xcodebuild test-without-building -project teste/Teste.xcodeproj -scheme Toques -destination "id=$S" -derivedDataPath build/teste -resultBundlePath "$SAIDA/toques.xcresult" > "$SAIDA/toques.txt" 2>&1 || R=1
    kill $VIGIA 2>/dev/null || true
    hora "fim (resultado $R)"
    grep -E "error:|Test Case|TEST " "$SAIDA/toques.txt" | cut -c1-600 || true
    # o Xcode às vezes não consegue abrir o app vizinho numa máquina lenta: o Shape Up ainda nem foi tocado, então conta como não ter começado
    if grep -q "Test Case" "$SAIDA/toques.txt" && ! grep -q "Failed to launch.*Vizinho.*Timed out" "$SAIDA/toques.txt"; then break; fi
    echo "O teste nem começou:"; tail -c 3000 "$SAIDA/toques.txt"
  done
  sleep 3; xcrun xcresulttool export attachments --path "$SAIDA/toques.xcresult" --output-path "$SAIDA/fotos" > /dev/null || true
  return $R
}
conferir() {
  grep -ah "TESTE" "$SAIDA"/console*.txt || true
  R=0
  for t in "arquivo" "saude sem permissao" "nuvem responde" "dados voltaram do arquivo" "leitor de tabela" "camera disponivel" "fora do backup Library/App" "fora do backup Library/WebKit" "lembretes marcados" "saude recebeu" "peso veio do saude" "treino veio do saude"; do
    grep -aq "TESTE ok $t" "$SAIDA"/console*.txt || { echo "FALTOU: $t"; R=1; }
  done
  if grep -aq "TESTE falhou" "$SAIDA"/console*.txt; then R=1; fi
  return $R
}
if [ $# -gt 0 ]; then "$1"; else compilar; abrir; R=0; tocar || R=1; conferir || R=1; exit $R; fi
