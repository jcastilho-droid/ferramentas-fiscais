# Ferramentas Fiscais

Ferramentas gratuitas para o dia a dia fiscal, que rodam inteiras no navegador: os arquivos não são enviados para nenhum servidor.

Site: https://jcastilho-droid.github.io/ferramentas-fiscais/

| Ferramenta | Pasta | O que faz |
|---|---|---|
| Gerador de DANFSe | `danfse/` | XMLs de NFS-e nacional → DANFSe em PDF (NT 008), com situação pelos XMLs de evento |
| XML Fiscal | `xml-fiscal/` | XMLs de NF-e/NFC-e → Excel com Resumo, Notas e Itens (ICMS, ST, IPI, PIS, COFINS, IBS, CBS, IS) |
| Consultas CBS/IBS | `consultas/` | cClassTrib/CST, NCM, NBS, base de cálculo (art. 12 da LC 214/2025) e validação do grupo IBS/CBS em XMLs. Lê as tabelas do repositório `calculadora-cbs-ibs` |
| Busca CNPJ | `cnpj/` | Consulta em lote via BrasilAPI (com CNPJ.ws de reserva) e exportação para Excel |
| Tudo em PDF | `pdf/` | Juntar, dividir, girar, comprimir, converter para Excel/Word/texto e OCR em português |
| Calculadora CBS/IBS | `calculadora/` | Nota (regime regular), nota com Imposto Seletivo e compra governamental, pedágio e Simples Nacional. Motor em JavaScript (`calculadora/motor.js`) que reproduz as regras e o arredondamento da calculadora oficial da Receita |
| Consulta LC 214/2025 | `lc214/` | Busca na LC 214/2025 por assunto, artigo, NCM ou anexo (texto do Planalto de 06/12/2026) e download da skill `lc214-ibs-cbs` para o Claude |

## Componentes de terceiros

- Motor da calculadora: porta para JavaScript dos projetos oficiais `calculadora-rtc-regime-regular` e `calculadora-rtc-simples-nacional` da Receita Federal (licença MIT). As tabelas em `calculadora/dados/` foram exportadas do banco oficial (migrações Flyway) e as contas usam decimal.js com a mesma precisão (34 dígitos, HALF_EVEN). Conferido contra os testes oficiais de classificação, compras governamentais, arredondamento, pedágio e Simples.
- Motor do DANFSe: projeto oficial `calculadora-rtc-gerador-danfse` da Receita Federal (licença MIT), compilado para WebAssembly a partir de `cmd/danfse-wasm`.
- JSZip 3.10.1 (MIT), ExcelJS 4.4.0 (MIT), pdf.js 3.11.174 (Apache 2.0), pdf-lib 1.17.1 (MIT), docx 8.5.0 (MIT), Tesseract.js 5.1.1 e tesseract.js-core (Apache 2.0) com o modelo `por` 4.0.0_best_int.

Para recompilar o motor do DANFSe:

```bash
GOOS=js GOARCH=wasm CGO_ENABLED=0 go build -ldflags="-s -w" -o danfse/danfse.wasm ./cmd/danfse-wasm
cp "$(go env GOROOT)/lib/wasm/wasm_exec.js" danfse/
```

A página `consultas/` busca os dados em `../../calculadora-cbs-ibs/dados/`, então os dois repositórios precisam estar publicados no mesmo GitHub Pages (mesmo usuário).

## Publicação

GitHub Pages servindo a branch `main`, pasta raiz.

## Visual

`assets/visual.css` e `assets/visual.js` são comuns a todas as páginas: cor de cada ferramenta, cabeçalho com ícone e passo a passo, e o botão de modo noturno (segue o sistema até a pessoa escolher; a escolha fica salva no navegador).
