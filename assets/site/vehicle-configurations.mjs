const directory = '/assets/configurador-xiangyuan/';
const angle = (file, label, body, rims, mirror = false) => ({ src: directory + file + '.jpg', label, body, rims, mirror });
const front = 'Frente a três quartos';
const opposite = 'Lado oposto';
const rear = 'Traseira';
const sq4Body = 'M244 44 L249 45 Q251 74 251 102 Q252 112 256 120 Q260 129 258 144 L254 150 L255 140 Q255 125 246 123 Q231 119 224 137 L222 154 Q210 161 164 173 L161 169 Q166 149 157 141 Q155 135 145 138 Q129 139 124 153 Q122 158 122 173 Q122 182 117 184 Q114 184 113 181 L112 151 Q111 143 104 142 L54 137 Q47 136 46 143 L45 167 Q45 173 44 171 Q42 164 44 147 Q44 137 48 131 L57 117 Q58 111 62 107 Q63 116 67 119 Q81 124 98 123 Q110 122 120 115 L135 112 Q140 110 141 104 L130 107 L143 86 Q145 84 167 83 L172 82 Q184 83 191 80 L214 76 Q228 74 237 68 Q246 62 244 44 Z M63 102 Q70 87 85 81 Q107 83 142 82 Q146 84 142 89 L130 106 Q103 108 64 104 Z';
const sq4Rims = [[144,173,13,19],[238,151,9,16]];

// Positions follow the same 300 × 225 frame for every photograph.
const models = {
  'xiangyuan-sx-sq4': [
    angle('sx-sq4-frente', front, sq4Body, sq4Rims),
    angle('sx-sq4-oposto', opposite, sq4Body, sq4Rims, true),
    angle('sx-sq4-rear', 'Traseira a três quartos', 'M37 118 Q41 97 55 79 Q76 75 124 76 L147 73 Q164 67 178 56 L217 56 Q233 77 259 65 L263 87 L262 109 L266 128 Q269 153 261 172 L207 192 L195 188 Q192 155 177 149 Q152 135 141 153 L141 174 L72 156 Q70 122 52 117 Q43 115 37 124 Z', [[49,145,8,12],[167,183,17,20]])
  ],
  'luzion-tres-rodas': [
    angle('sq3-frente', front, 'M50 119 Q51 92 70 77 L115 74 L146 78 L169 66 Q182 69 230 62 L239 79 Q242 109 250 128 L246 144 Q245 130 234 125 Q216 123 214 159 L149 178 L99 174 Q92 148 80 134 Q61 120 52 132 Z', [[73,173,12,16],[233,155,8,13]]),
    angle('sq3-oposto', opposite, 'M60 75 L63 63 Q92 82 124 72 L148 78 L214 72 Q242 82 249 106 L250 128 L241 133 Q227 116 214 135 L198 160 L181 173 L91 165 Q88 127 71 128 Q54 128 53 143 Q45 132 51 115 Z', [[72,159,9,14],[227,173,11,15]]),
    angle('sq3-traseira', rear, 'M105 64 Q115 58 122 66 L183 66 L195 61 Q204 70 204 99 L211 145 L207 177 L194 174 L192 152 Q190 139 177 139 L125 139 Q111 139 105 170 L94 170 L89 151 L92 106 Z', [])
  ],
  'xiangyuan-triciclo-lazer': [
    angle('leisure-frente', front, 'M42 110 L49 45 Q48 30 63 30 Q110 25 139 33 L165 41 L158 47 Q121 37 64 42 L61 103 L64 113 L62 120 Q46 119 41 138 Z M47 110 Q53 102 60 113 L67 131 L78 142 L82 169 L164 174 Q170 151 168 115 L164 71 L170 69 L188 83 L229 85 L247 92 Q255 100 254 121 Q248 132 233 137 L216 163 L183 178 L158 180 L84 170 L80 155 Q65 129 47 142 Z M224 143 L248 143 L251 150 L229 159 Z', [[61,166,10,13],[238,172,11,14]]),
    angle('leisure-oposto', opposite, 'M48 116 Q48 91 69 83 L123 79 L135 55 Q157 30 205 30 Q232 28 244 36 L248 92 L253 107 L257 131 Q243 117 230 130 L218 155 L201 162 L198 152 Q220 136 211 115 L227 105 L232 62 Q221 40 170 46 L153 50 L143 75 L138 108 L139 147 L149 159 L199 152 L203 165 L131 177 L91 176 L69 153 Q59 137 48 142 Z', [[63,176,12,15],[239,160,9,13]])
  ],
  'xiangyuan-sq3-pickup': [
    angle('sq3-pickup-frente', front, 'M29 96 L88 96 L96 55 L106 52 L190 83 L229 89 Q252 96 262 111 L261 128 Q256 139 243 145 L229 161 L206 172 L83 160 L71 153 Q74 122 51 126 Q35 128 33 151 L25 146 Z M104 56 L110 55 L109 83 L96 85 Z', [[50,156,10,13],[248,164,11,13]]),
    angle('sq3-pickup-traseira', rear, 'M62 112 L112 151 L176 110 L183 77 L193 79 L229 66 L233 77 L230 97 L220 112 L178 150 L153 164 Q143 157 128 167 L117 190 L106 187 L79 163 L65 142 Z M124 55 L132 57 L131 82 L120 91 L119 87 Z', [[135,179,11,10]])
  ],
  'xiangyuan-sq4-pickup': [
    angle('sq4-pickup-frente', front, 'M32 92 L93 94 L99 44 L110 46 L108 78 L165 82 L183 77 L218 85 L232 91 L254 108 L264 122 L270 135 L269 153 L239 171 Q245 138 219 135 Q193 131 186 157 L73 149 Q72 120 51 120 Q36 121 34 137 Z', [[51,147,10,13],[213,166,15,15]]),
    angle('sq4-pickup-traseira', rear, 'M30 98 L101 96 L106 44 L115 43 L115 78 L151 78 L155 43 L169 44 L170 79 L235 81 L250 90 L265 111 L271 137 L265 151 L265 143 Q263 119 246 126 Q233 127 234 152 L145 169 Q145 137 122 137 Q100 136 94 160 L42 155 L32 147 Z', [[122,167,13,16],[253,148,9,13]])
  ],
  'xiangyuan-sq4-cargo-box': [
    angle('sq4-caixa-frente', front, 'M18 127 L84 127 L93 61 L106 58 L101 97 L169 99 L192 96 L224 101 Q243 108 253 123 L266 142 L266 171 L232 181 Q231 153 206 151 Q181 145 174 172 L69 162 Q68 138 47 139 Q31 139 28 158 L18 155 Z', [[52,164,9,12],[202,175,12,13]]),
    angle('sq4-caixa-traseira', rear, 'M39 130 L179 131 L181 69 L187 68 L188 94 L232 96 L246 101 L255 117 L261 132 L258 143 Q253 128 244 133 Q237 135 233 152 L166 170 Q164 143 149 143 Q130 139 124 174 L81 175 L43 166 Z', [[146,177,10,14],[250,151,7,10]])
  ]
};

// Indicative swatches transcribed from the numbered photographs in the supplier catalogue.
export const paintColours = [
  ['Azul violeta','566695'],['Branco','e6e5e3'],['Azul-claro e branco','81a4bb'],['Preto','27292b'],['Cinzento escuro','555b60'],
  ['Verde acinzentado','7a8a82'],['Vermelho escuro','8b2332'],['Prateado','afb8bf'],['Branco champanhe','d7ccb7'],['Amarelo','eac229'],
  ['Roxo','674096'],['Laranja','d36a22'],['Azul metalizado','315b87'],['Azul turquesa','2082a1'],['Azul vivo','2348bc'],
  ['Azul-claro','9db4be'],['Verde-claro','a8bb8d'],['Rosa-claro','e6ccd3'],['Cinzento lavanda','9a92a7'],['Verde lima','8db846'],
  ['Castanho','80513c'],['Branco creme','e0d9c8'],['Vermelho metalizado','ad2933'],['Branco e cinzento-claro','c5c7c7'],['Vermelho vivo','d32d32'],
  ['Azul-claro','839eb2'],['Bege champanhe','b8a797'],['Cinzento','858b90'],['Cinzento antracite','535458'],['Verde cinza','526365']
].map(([label, colour], index) => ({ id: String(index + 1), label, hex: '#' + colour }));

const finish = (id, label, image, hex) => ({ id, label, src: directory + image + '.jpg', hex });
export const cabins = [finish('preto','Preto','interior-preto','#292929'),finish('bege','Bege','interior-bege','#c4a982'),finish('branco','Branco','interior-branco','#e6decf')];
export const wheels = [finish('pretas','Pretas','jantes-pretas','#27282a'),finish('prateadas','Prateadas','jantes-prateadas','#b5b9bd')];

export const anglesFor = slug => Object.hasOwn(models, slug) ? models[slug] : null;

export function selectionSummary(slug, params) {
  if (!anglesFor(slug)) return '';
  const paint = paintColours.find(item => item.id === params.get('cor'));
  const cabin = cabins.find(item => item.id === params.get('interior'));
  const wheel = wheels.find(item => item.id === params.get('jantes'));
  return [paint && `Cor exterior ${paint.id} (${paint.label})`, cabin && `Interior ${cabin.label.toLowerCase()}`,
    wheel && `Jantes ${wheel.label.toLowerCase()}`].filter(Boolean).join(' · ');
}
