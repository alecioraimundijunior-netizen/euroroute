# EuroRoute (protótipo)

GPS para camiões em Portugal, Europa e Reino Unido, feito com os serviços da HERE (mapa, rota para camião com peso, altura e eixos, e trânsito em tempo real).

Abra a página, cole a sua chave HERE (platform.here.com) quando for pedida e calcule uma rota. A chave fica guardada só no navegador desse aparelho; não está neste repositório.

O que já faz:
- rota de camião com trânsito, entre dois endereços ou a partir do GPS
- navegação ao vivo: segue a posição, instruções por voz em português, recalcula sozinho se sair da rota ou se houver uma rota mais rápida
- velocidade atual e limite para pesados: o limite da estrada baixa para o limite legal do camião no país (tipo de estrada, peso e reboque), com a tabela `tools/limites/limites-pesados.json`
- faixa da viagem com postos, parques de camiões e perigos (obras, acidentes, veículos na berma)
- sem rede: mapa do tablet (Configurações → Mapas sem rede) e rotas de camião calculadas no próprio tablet com as redes de estradas OpenStreetMap de cada país (ação "Rotas sem rede" do GitHub, release `rotas`); "Modo sem rede" desliga tudo o que vai à internet
- rotas sem rede com as instruções na língua escolhida na app (português, inglês, espanhol, romeno, ucraniano)
- perfis de camião guardados, modo noite, modo "Simular viagem" para testar sem conduzir

## Créditos de terceiros

- Limites de velocidade dos camiões: tabela gerada por `tools/limites/gerar_limites.py` a partir de [osm-legal-default-speeds](https://github.com/westnordost/osm-legal-default-speeds) (código BSD-3-Clause, © Tobias Zwick), que lê a página [Default speed limits](https://wiki.openstreetmap.org/wiki/Default_speed_limits) da wiki do OpenStreetMap (texto CC BY-SA 2.0). Para atualizar: baixar `demo/distribution/legal_default_speeds.json` desse projeto e correr o script.
- Frases das manobras sem rede: texto próprio, com a forma das frases do [osrm-text-instructions](https://github.com/Project-OSRM/osrm-text-instructions) (BSD-2-Clause) como referência.
- Redes de estradas e mapas: © colaboradores do OpenStreetMap (ODbL).
