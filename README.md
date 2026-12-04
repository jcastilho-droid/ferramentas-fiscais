# Ferramentas Fiscais

Ferramentas gratuitas para o dia a dia fiscal, que rodam inteiras no navegador: os arquivos não são enviados para nenhum servidor.

Site: https://jcastilho-droid.github.io/ferramentas-fiscais/

| Ferramenta | Pasta | O que faz |
|---|---|---|
| Gerador de DANFSe | `danfse/` | XMLs de NFS-e nacional → DANFSe em PDF (NT 008), com situação pelos XMLs de evento |
| XML Fiscal | `xml-fiscal/` | XMLs de NF-e/NFC-e → Excel com Resumo, Notas e Itens (ICMS, ST, IPI, PIS, COFINS, IBS, CBS, IS) |
| Calculadora CBS/IBS | repositório `calculadora-cbs-ibs` | Cálculo de CBS e IBS |

## Componentes de terceiros

- Motor do DANFSe: projeto oficial `calculadora-rtc-gerador-danfse` da Receita Federal (licença MIT), compilado para WebAssembly a partir de `cmd/danfse-wasm`.
- JSZip 3.10.1 (MIT), ExcelJS 4.4.0 (MIT), pdf.js 3.11.174 (Apache 2.0).

Para recompilar o motor do DANFSe:

```bash
GOOS=js GOARCH=wasm CGO_ENABLED=0 go build -ldflags="-s -w" -o danfse/danfse.wasm ./cmd/danfse-wasm
cp "$(go env GOROOT)/lib/wasm/wasm_exec.js" danfse/
```

## Publicação

GitHub Pages servindo a branch `main`, pasta raiz.
