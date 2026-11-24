# PianoBar

App de celular para aprender a tocar uma partitura de piano em PDF. O app identifica as notas escritas e destaca no teclado virtual quais teclas tocar, quais manter pressionadas e em que ordem avançar.

## Rodar o protótipo

Na pasta do projeto, execute:

```powershell
npm.cmd ci
npm.cmd run web
```

Abra o endereço mostrado pelo Expo. Para iniciar o servidor de desenvolvimento para celular, use `npm.cmd start` e abra o projeto em um cliente compatível com o Expo SDK 57.

O protótipo em React Native e TypeScript traz os três primeiros compassos de *My Immortal*, transcritos e conferidos. Em **Notas descendo**, escolha o andamento entre 30 e 160 BPM e pressione **Começar**. Toque quando a barra chegar à linha acima do teclado. Mantenha a tecla pressionada até a barra passar pela linha. Em **Passo a passo**, percorra os 24 passos no seu ritmo. A importação de PDF e o reconhecimento automático são etapas futuras.

Toque nas teclas brancas ou pretas para ouvir as notas. Em **Notas descendo**, o app também toca o trecho no BPM selecionado. Use **Som ligado** para desligar o acompanhamento e praticar só com o guia visual. As amostras de piano são sintetizadas e estão incluídas no app.

## Primeira versão

A primeira versão será testada com os três primeiros compassos da partitura de *My Immortal*, no arquivo `Evanescence-My-immortal-sheet-music.pdf`. Na primeira página, o piano ocupa as duas pautas unidas pela chave, em claves de sol e fá. A pauta de voz fica acima, junto às cifras e aos diagramas de violão. A leitura deve selecionar as duas pautas do piano.

1. **Importar.** Selecionar um PDF no celular.
2. **Conferir.** Ver os passos reconhecidos junto ao compasso de origem. Sinalizar trechos ambíguos ou com símbolos ainda sem suporte para revisão.
3. **Praticar.** Percorrer o trecho com os controles **Anterior** e **Próximo**. O teclado destaca na oitava certa as notas que começam juntas e distingue essas teclas das que continuam pressionadas.

O avanço é manual no primeiro protótipo. A duração escrita continua relevante para saber quando soltar uma tecla, mesmo com o avanço manual. Repetições, pedal, dedilhado e acompanhamento em tempo real ficam para etapas posteriores.

## Como organizar o código

| Módulo | Responsabilidade |
| --- | --- |
| Importação | Abrir o PDF e renderizar a página, preservando a referência à origem. |
| Reconhecimento óptico de música (OMR) | Identificar pautas, claves, armadura, acidentes, notas e pausas na imagem. Interpretar os inícios e as durações das notas nas duas pautas do piano. |
| Modelo musical | Registrar cada nota com altura, oitava, início, duração, pauta e referência à página e ao compasso. Agrupar os eventos pelo tempo musical para gerar os passos. |
| Prática | Mostrar o compasso e destacar no teclado as notas novas e as que permanecem pressionadas. |

A tela de prática depende apenas da sequência de passos. Assim, dá para validar a experiência com uma música curta cadastrada manualmente antes de integrar a leitura de PDF.

## Ordem de implementação

1. Transcrever e conferir manualmente os três primeiros compassos do PDF. Usar essa referência para montar a tela de prática.
2. Testar o reconhecimento a partir da imagem da primeira página e comparar o resultado com a transcrição. Conferir a seleção das pautas do piano, as alturas com a armadura aplicada, as oitavas, a simultaneidade e a duração das notas.
3. Integrar a importação, a conferência e o teclado. Validar se o trecho importado produz a mesma sequência da referência e se os trechos que exigem revisão são identificados.

A ordem de lançamento entre Android e iOS fica em aberto nesta etapa.

## Avaliação do Audiveris

O Audiveris 5.11.0 processou a primeira página do PDF em modo batch e separou a voz da parte de piano, com duas pautas. Na comparação visual dos três primeiros compassos, exportou 35 das 38 notas esperadas. As 24 notas da pauta superior e as 11 notas mais curtas da pauta inferior coincidiram em altura, início e duração com o trecho conferido.

| Compasso | Nota omitida | Início | Duração |
| --- | --- | --- | --- |
| 1 | Lá2 | Primeiro tempo | Quatro tempos |
| 2 | Dó♯3 | Primeiro tempo | Quatro tempos |
| 3 | Lá2 | Primeiro tempo | Quatro tempos |

A omissão se repetiu em duas execuções. Na segunda, o projeto do Audiveris foi salvo normalmente. As duas execuções ocorreram sem idiomas instalados para o OCR de texto. O restante da página e as outras cinco páginas estão fora desta comparação.

O Audiveris segue como candidato para gerar uma transcrição inicial. Para usar a saída no teclado, o app precisa permitir conferência e correção. Um teste de regressão deve verificar que as semibreves do baixo começam junto com as primeiras notas da pauta superior e continuam soando até o fim de cada compasso.
