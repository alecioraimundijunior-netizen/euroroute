# EuroRoute (protótipo)

GPS para camiões em Portugal, Europa e Reino Unido, feito com os serviços da HERE (mapa, rota para camião com peso, altura e eixos, e trânsito em tempo real).

Abra a página, cole a sua chave HERE (platform.here.com) quando for pedida e calcule uma rota. A chave fica guardada só no navegador desse aparelho; não está neste repositório.

O que já faz:
- rota de camião com trânsito, entre dois endereços ou a partir do GPS
- navegação ao vivo: segue a posição, instruções por voz em português, recalcula sozinho se sair da rota ou se houver uma rota mais rápida
- velocidade atual e limite para pesados: o limite da estrada baixa para o limite legal do camião no país (tipo de estrada, peso e reboque), com a tabela `tools/limites/limites-pesados.json`
- faixa da viagem com postos, parques de camiões e perigos (obras, acidentes, veículos na berma)
- sem rede: mapa do tablet (Configurações → Mapas sem rede) e rotas de camião calculadas no próprio tablet com as redes de estradas OpenStreetMap de cada país (ação "Rotas sem rede" do GitHub, release `rotas`); "Modo sem rede" desliga tudo o que vai à internet
- camada camião no tablet (Configurações → Mapas sem rede → Camada camião; ação "Camada camião" do GitHub, release `camiao`): proibições e limites para camiões, parques, áreas de serviço e postos do OpenStreetMap, usados em vez do Overpass quando existem e também sem rede
- países sem rede: Portugal, Espanha, França, Reino Unido, Holanda, Bélgica, Alemanha e Áustria
- rotas sem rede com as instruções na língua escolhida na app (português, inglês, espanhol, romeno, ucraniano)
- perfis de camião guardados, modo noite, modo "Simular viagem" para testar sem conduzir

## Créditos de terceiros

- Limites de velocidade dos camiões: tabela gerada por `tools/limites/gerar_limites.py` a partir de [osm-legal-default-speeds](https://github.com/westnordost/osm-legal-default-speeds) (código BSD-3-Clause, © Tobias Zwick), que lê a página [Default speed limits](https://wiki.openstreetmap.org/wiki/Default_speed_limits) da wiki do OpenStreetMap (texto CC BY-SA 2.0). Para atualizar: baixar `demo/distribution/legal_default_speeds.json` desse projeto e correr o script.
- Frases das manobras sem rede: texto próprio, com a forma das frases do [osrm-text-instructions](https://github.com/Project-OSRM/osrm-text-instructions) (BSD-2-Clause) como referência.
- Camada camião: feita com o [Planetiler](https://github.com/onthegomap/planetiler) (Apache-2.0), esquema em `tools/camiao/camiao.yml`.
- Ícones do mapa à escolha: [Tabler Icons](https://github.com/tabler/tabler-icons) (MIT, © Paweł Kuna), [Maki](https://github.com/mapbox/maki) (CC0) e [Phosphor Icons](https://github.com/phosphor-icons/core) (MIT, © Phosphor Icons). Só os desenhos usados estão dentro do `index.html` (constante `ICS`).
- Letra B612 (Airbus, [polarsys/b612](https://github.com/polarsys/b612), SIL OFL 1.1), carregada do Google Fonts.
- Ícones da ficha dos parques e postos: [Tabler Icons](https://tabler.io/icons) (MIT, © Paweł Kuna).
- Serviços dos parques: lista oficial de parques de camiões da UE ([data.europa.eu](https://data.europa.eu/data/datasets/etpa), Reg. Delegado 885/2013), convertida por `tools/parques-ue/gerar.py`.
- Redes de estradas e mapas: © colaboradores do OpenStreetMap (ODbL).

## App Android (teste)

A pasta `app-android` transforma a mesma página numa app Android com o [Capacitor](https://capacitorjs.com) (MIT): o GPS da navegação continua com o ecrã desligado ou com outra app à frente (plugin background-geolocation, MIT, com a notificação "Navegação EuroRoute") e o ecrã fica sempre ligado a navegar (plugin keep-awake, MIT). A voz usa a voz do sistema Android (plugin text-to-speech, MIT), que funciona sem internet quando a voz portuguesa está descarregada no tablet (Definições → Idioma → Conversão de texto em voz).
A ação "App Android" do GitHub faz o APK de teste (Actions → App Android → Artifacts). Para instalar no tablet: descarregar o zip, tirar o `app-debug.apk` e abri-lo no tablet (permitir instalar de fontes desconhecidas).
Para atualizar à mão: `cd app-android && npm ci && npm run sync` (precisa do Node 24).
