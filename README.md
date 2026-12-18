# EuroRoute (protótipo)

GPS para camiões em Portugal, Europa e Reino Unido, feito com os serviços da HERE (mapa, rota para camião com peso, altura e eixos, e trânsito em tempo real).

Abra a página, cole a sua chave HERE (platform.here.com) quando for pedida e calcule uma rota. A chave fica guardada só no navegador desse aparelho; não está neste repositório.

O que já faz:
- rota de camião com trânsito, entre dois endereços ou a partir do GPS
- navegação ao vivo: segue a posição, instruções por voz em português, recalcula sozinho se sair da rota ou se houver uma rota mais rápida
- velocidade atual e limite para pesados
- faixa da viagem com postos, parques de camiões e perigos (obras, acidentes, veículos na berma)
- sem rede: mapa do tablet (Configurações → Mapas sem rede) e rotas de camião calculadas no próprio tablet com as redes de estradas OpenStreetMap de cada país (ação "Rotas sem rede" do GitHub, release `rotas`); "Modo sem rede" desliga tudo o que vai à internet
- perfis de camião guardados, modo noite, modo "Simular viagem" para testar sem conduzir
