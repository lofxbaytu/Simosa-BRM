#!/usr/bin/env bash
# 確定性自我檢查(第四十輪;docs/ops/確定性自我檢查.md):執行 SimCore.Host --self-check,把確定性代碼大大地印出來,並告訴您報告檔在哪裡。
#   在船上筆電與教官筆電各執行一次,比對兩台印出的確定性代碼(XXXX-XXXX-XXXX);不開任何埠、不連網路,約數秒。
#   報告檔預設寫到安裝根目錄的 build/records/self-check/self-check-<UTC 時間>.txt;--out 可指定(相對路徑以安裝根目錄為準)。
# 用法:self-check.sh [--out <路徑>] [--no-wait]
#   --no-wait:結束時不停在「按 Enter 關閉」(測試與批次用)。結束碼與 SimCore.Host 相同(0 完成、2 錯誤)。
set -uo pipefail
LAUNCH_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$LAUNCH_DIR/launch-common.sh"
OUT=""; NO_WAIT=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --out) OUT="${2:-}"; [[ -n "$OUT" ]] || { echo "--out 需要路徑" >&2; exit 2; }; shift 2 ;;
    --no-wait) NO_WAIT=1; shift ;;
    -h|--help) sed -n 2,6p "${BASH_SOURCE[0]}"; exit 0 ;;
    *) echo "未知參數:$1" >&2; exit 2 ;;
  esac
done
wait_close() { [[ $NO_WAIT == 1 ]] || read -r -p "按 Enter 關閉" _ || true; }

# 5 列高的方塊字(只需要十六進位數字與連字號)
glyph() {
  case "$1" in
    0) G=('#####' '#   #' '#   #' '#   #' '#####') ;;
    1) G=('  #  ' ' ##  ' '  #  ' '  #  ' ' ### ') ;;
    2) G=('#####' '    #' '#####' '#    ' '#####') ;;
    3) G=('#####' '    #' ' ####' '    #' '#####') ;;
    4) G=('#   #' '#   #' '#####' '    #' '    #') ;;
    5) G=('#####' '#    ' '#####' '    #' '#####') ;;
    6) G=('#####' '#    ' '#####' '#   #' '#####') ;;
    7) G=('#####' '    #' '   # ' '  #  ' '  #  ') ;;
    8) G=('#####' '#   #' '#####' '#   #' '#####') ;;
    9) G=('#####' '#   #' '#####' '    #' '#####') ;;
    A) G=('  #  ' ' # # ' '#   #' '#####' '#   #') ;;
    B) G=('#### ' '#   #' '#### ' '#   #' '#### ') ;;
    C) G=(' ####' '#    ' '#    ' '#    ' ' ####') ;;
    D) G=('#### ' '#   #' '#   #' '#   #' '#### ') ;;
    E) G=('#####' '#    ' '#### ' '#    ' '#####') ;;
    F) G=('#####' '#    ' '#### ' '#    ' '#    ') ;;
    -) G=('   ' '   ' '###' '   ' '   ') ;;
    *) G=('' '' '' '' '') ;;
  esac
}
big_code() {
  local code="$1" row i line
  for row in 0 1 2 3 4; do
    line="   "
    for ((i = 0; i < ${#code}; i++)); do glyph "${code:i:1}"; line+="${G[row]}  "; done
    echo "${line%"${line##*[! ]}"}"
  done
}

ROOT="$(launch_root)"
cd "$ROOT" || exit 2
export SIMOSA_BRM_ROOT="$ROOT" DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1
export DOTNET_CLI_HOME="${DOTNET_CLI_HOME:-$ROOT/.cache/dotnet-home}" NUGET_PACKAGES="${NUGET_PACKAGES:-$ROOT/.cache/nuget/packages}"
command -v dotnet >/dev/null || { echo "找不到 dotnet(需安裝 .NET 8 執行階段)" >&2; wait_close; exit 2; }
HOST_DLL="$(find_dll simcore SimCore.Host SimosaBRM.SimCore.Host.dll "$ROOT")" || { echo "找不到 SimosaBRM.SimCore.Host.dll(安裝根目錄 $ROOT)" >&2; wait_close; exit 2; }

echo "Simosa BRM 確定性自我檢查 — 安裝根目錄 $ROOT"
args=(--self-check); [[ -n "$OUT" ]] && args+=(--out "$OUT")
LOG="$(mktemp "$ROOT/build/tmp/self-check.XXXXXX" 2>/dev/null || { mkdir -p "$ROOT/build/tmp" && mktemp "$ROOT/build/tmp/self-check.XXXXXX"; })"
dotnet "$HOST_DLL" "${args[@]}" | tee "$LOG"
code_exit=${PIPESTATUS[0]}
report="$(sed -n 's/^REPORT //p' "$LOG" | tail -n 1)"
rm -f "$LOG"
code=""; incomplete=""
if [[ $code_exit == 0 && -n "$report" && -f "$report" ]]; then
  line="$(grep -E '^determinism-code [0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}( incomplete)?$' "$report" | tail -n 1)"
  code="$(awk '{print $2}' <<<"$line")"; [[ "$line" == *" incomplete" ]] && incomplete=1
fi
echo
if [[ -n "$code" ]]; then
  echo "確定性代碼(請抄下來,與另一台筆電比對):"
  echo
  big_code "$code"
  echo
  echo "   $code${incomplete:+(不完整:缺少情境檔,只能與同樣缺少的電腦比對)}"
  echo
  echo "報告檔:$report"
  echo "兩台的代碼相同:同一份紀錄在兩台上重新模擬會得到相同的狀態雜湊(在這項檢查涵蓋的範圍內)。"
  echo "不同:照常使用即可,紀錄檔與重播檢視不受影響;請把兩台的報告檔交給開發者。"
else
  echo "自我檢查沒有完成(結束碼 $code_exit):請看上面的訊息;需要協助時把這個視窗的內容交給開發者" >&2
  [[ $code_exit == 0 ]] && code_exit=2
fi
wait_close
exit "$code_exit"
