# PianoBar

Protótipo de aplicativo para praticar piano com um teclado virtual. Você pode escolher uma música da Biblioteca ou importar uma partitura em MusicXML ou um arquivo MIDI. O teclado mostra quais notas tocar, manter pressionadas e soltar.

**Formatos aceitos:** `.musicxml`, `.mxl`, `.mid` e `.midi`, até 8 MB por arquivo. A importação direta de PDF ainda não está disponível.

## Rodar o protótipo

No Windows, execute na pasta do projeto:

```powershell
npm.cmd ci
npm.cmd run web
```

Abra o endereço mostrado pelo Expo. Para desenvolvimento no celular, execute `npm.cmd start` e abra o projeto em um cliente compatível com o Expo SDK 57.

## Biblioteca e prática

- **Biblioteca.** O catálogo inclui os três primeiros compassos de *My Immortal* e quatro compassos de *Brilha, Brilha, Estrelinha* e *Ode à Alegria*.
- **Importar música.** Selecione um arquivo e escolha a parte ou trilha quando houver várias opções. A música fica salva localmente no aparelho ou navegador.
- **Configurações → Escolher pasta.** O app varre os arquivos que estão diretamente na pasta selecionada. Use **Varrer pasta** para procurar novidades. A varredura ignora arquivos já identificados e indica quando é preciso escolher uma parte manualmente. O navegador ou sistema pode solicitar que você selecione a pasta novamente.
- **Notas descendo.** Escolha um andamento de 30 a 160 BPM. Toque quando a barra chegar à linha acima do teclado e segure a tecla até a barra passar pela linha. Use **Som ligado** para desligar o acompanhamento.
- **Passo a passo.** Avance manualmente para conferir as teclas que começam a soar, continuam pressionadas ou devem ser soltas. As teclas virtuais produzem som nos dois modos. Em trechos com uma extensão maior, deslize o teclado na horizontal.

## Editar e exportar

Em **Biblioteca → Editar partitura**, escolha um compasso de uma música importada. No **Pentagrama**, toque numa nota para editar a altura, o início ou a duração e ver a prévia da alteração. A **Lista de notas** mostra os valores exatos. Também é possível adicionar e remover notas.

O início é contado em semínimas a partir de 1 em cada compasso. Uma colcheia dura 0,5 semínima e uma semibreve dura 4. **Salvar partitura** grava a versão de prática na Biblioteca local. **Exportar MusicXML** gera um novo arquivo para baixar no navegador ou compartilhar no celular.

## Limites atuais

- A prática usa um BPM fixo. Mudanças de andamento e repetições automáticas do arquivo ficam fora da reprodução. Os compassos seguem a ordem escrita.
- O MIDI é tocado com som de piano. Pedal e variações de altura ficam fora da importação.
- O pentagrama e a exportação são reconstruídos a partir das notas importadas. A aparência e os detalhes de notação podem diferir da partitura de origem.

## Partituras disponíveis apenas em PDF

Converta o PDF fora do PianoBar com o Audiveris, confira a transcrição e importe o `.mxl` ou `.musicxml` resultante. No teste externo com o Audiveris 5.11.0, foram reconhecidas 35 das 38 notas dos três primeiros compassos de *My Immortal*. Faltaram as três notas graves sustentadas. O teste não avaliou o restante da música. [Manual de exportação do Audiveris](https://audiveris.github.io/audiveris/_pages/tutorials/quick/export/)
