// ===== ALTURA REAL DO CABEÇALHO (evita sobreposição em qualquer tela) =====
const headerEl = document.querySelector('.site-header');
function medirHeader() {
  document.documentElement.style.setProperty('--header-h', headerEl.offsetHeight + 'px');
}
medirHeader();
if (window.ResizeObserver) new ResizeObserver(medirHeader).observe(headerEl);
window.addEventListener('resize', medirHeader);

// ===== NAVEGAÇÃO ESTÁTICA POR TELAS =====
const navLinks = [...document.querySelectorAll('nav a.l')];
const telas = {
  'inicio': document.getElementById('view-home'),
  'mapa': document.getElementById('view-mapa'),
  'como-usar': document.getElementById('view-como-usar'),
  'poluicao': document.getElementById('view-poluicao'),
  'sobre': document.getElementById('view-sobre')
};

function abrirTela(destino, atualizarHash = true) {
  const chave = telas[destino] ? destino : 'inicio';

  Object.entries(telas).forEach(([nome, el]) => {
    el.classList.toggle('tela-oculta', nome !== chave);
  });

  const travarRolagem = chave === 'inicio' || chave === 'mapa';
  document.documentElement.classList.toggle('sem-rolagem', travarRolagem);
  document.body.classList.toggle('modo-home', travarRolagem);

  navLinks.forEach(a => {
    if (a.dataset.tela === chave) {
      a.setAttribute('aria-current', 'page');
    } else {
      a.removeAttribute('aria-current');
    }
  });

  if (atualizarHash) {
    history.pushState(null, '', '#' + chave);
  }

  window.scrollTo({ top: 0, behavior: 'instant' });

  if (chave === 'mapa' && typeof map !== 'undefined') {
    setTimeout(() => map.invalidateSize(), 60);
  }
}

navLinks.forEach(a => {
  a.addEventListener('click', (e) => {
    e.preventDefault();
    abrirTela(a.dataset.tela);
  });
});

window.addEventListener('popstate', () => {
  const hash = location.hash.replace('#', '');
  abrirTela(hash || 'inicio', false);
});

// ===== MAPA LEAFLET + BACKEND =====
const API_URL = (location.hostname === 'localhost' || location.hostname === '127.0.0.1')
  ? 'http://localhost:8080/api/v1/pins'
  : 'https://astro-mapa-backend.clients.zenifra.com/api/v1/pins';

const MAX_PAYLOAD_BYTES = 1024;
const brasilBounds = L.latLngBounds(L.latLng(-33.75, -73.99), L.latLng(5.27, -28.84));
const limitesNavegacao = L.latLngBounds(L.latLng(-42.0, -85.0), L.latLng(14.0, -20.0));

const map = L.map('map-container', {
  preferCanvas: true,
  doubleClickZoom: false,
  maxBounds: limitesNavegacao,
  maxBoundsViscosity: 0.6,
  minZoom: 4
}).setView([-14.235, -51.925], 4);

L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  attribution: '&copy; OpenStreetMap',
  maxZoom: 19
}).addTo(map);




const GEOJSON_ESTADOS_URL = 'https://raw.githubusercontent.com/codeforamerica/click_that_hood/master/public/data/brazil-states.geojson';

const estiloEstadoPadrao = {
  color: 'rgba(157, 184, 255, 0.22)',
  weight: 1,
  fillColor: '#15c7f9',
  fillOpacity: 0
};

const estiloEstadoHover = {
  color: '#67e8f9',
  weight: 2,
  fillColor: '#15c7f9',
  fillOpacity: 0.08
};

const estiloEstadoAtivo = {
  color: '#8efdfe',
  weight: 2.2,
  fillColor: '#15c7f9',
  fillOpacity: 0.06
};

const estiloEstadoApagado = {
  color: 'rgba(157, 184, 255, 0.08)',
  weight: 1,
  fillColor: '#15c7f9',
  fillOpacity: 0
};

let camadaEstados = null;
let estadoSelecionado = null;

function pontoNoAnel(lng, lat, anel) {
  let dentro = false;
  for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
    const xi = anel[i][0], yi = anel[i][1];
    const xj = anel[j][0], yj = anel[j][1];
    const intersecta = ((yi > lat) !== (yj > lat)) &&
      (lng < (xj - xi) * (lat - yi) / (yj - yi) + xi);
    if (intersecta) dentro = !dentro;
  }
  return dentro;
}

function pontoNoEstado(lat, lng, geometry) {
  if (!geometry) return false;
  if (geometry.type === 'Polygon') {
    if (!pontoNoAnel(lng, lat, geometry.coordinates[0])) return false;
    for (let i = 1; i < geometry.coordinates.length; i++) {
      if (pontoNoAnel(lng, lat, geometry.coordinates[i])) return false;
    }
    return true;
  }
  if (geometry.type === 'MultiPolygon') {
    return geometry.coordinates.some(poly => {
      if (!pontoNoAnel(lng, lat, poly[0])) return false;
      for (let i = 1; i < poly.length; i++) {
        if (pontoNoAnel(lng, lat, poly[i])) return false;
      }
      return true;
    });
  }
  return false;
}


const OPACIDADE_NEVOA = 0.18;
const OPACIDADE_ATIVA = 0.95;

function opacidadeDoPino(lat, lng) {
  if (estadoSelecionado) {
    const dentro = pontoNoEstado(lat, lng, estadoSelecionado.feature.geometry);
    return dentro ? OPACIDADE_ATIVA : 0.12;
  }
  return map.getZoom() >= 8 ? OPACIDADE_ATIVA : OPACIDADE_NEVOA;
}

function atualizarOpacidadePinos() {
  camadaPinos.eachLayer(pino => {
    if (!pino.getLatLng || !pino.setStyle || pino === marcadorTemporario) return;
    const { lat, lng } = pino.getLatLng();
    pino.setStyle({ fillOpacity: opacidadeDoPino(lat, lng) });
  });
}

function selecionarEstado(layer, feature) {
  estadoSelecionado = layer;
  if (camadaEstados) {
    camadaEstados.eachLayer(l => {
      l.setStyle(l === layer ? estiloEstadoAtivo : estiloEstadoApagado);
    });
  }
  map.fitBounds(layer.getBounds(), { padding: [24, 24] });
  atualizarOpacidadePinos();
}

function limparSelecaoEstado(voltarZoomBrasil = true) {
  estadoSelecionado = null;
  if (camadaEstados) {
    camadaEstados.eachLayer(l => l.setStyle(estiloEstadoPadrao));
  }
  if (voltarZoomBrasil) {
    map.setView([-14.235, -51.925], 4, { animate: false });
  }
  atualizarOpacidadePinos();
}

let clickEstadoTimer = null;

fetch(GEOJSON_ESTADOS_URL)
  .then(r => {
    if (!r.ok) throw new Error('Erro ao carregar contornos dos estados.');
    return r.json();
  })
  .then(geojson => {
    camadaEstados = L.geoJSON(geojson, {
      style: estiloEstadoPadrao,
      onEachFeature: (feature, layer) => {
        const props = feature.properties || {};
        const nome = props.name || props.NOME_UF || props.nome || '';
        const sigla = props.sigla || props.SIGLA_UF || props.uf || '';
        const rotulo = sigla ? `${nome.toUpperCase()} (${sigla})` : nome.toUpperCase();

        if (rotulo) {
          layer.bindTooltip(rotulo, {
            sticky: true,
            direction: 'top',
            offset: [0, -8],
            className: 'tooltip-estado'
          });
        }

        layer.on({
          mouseover: () => {
            if (estadoSelecionado !== layer) {
              layer.setStyle(estiloEstadoHover);
            }
          },
          mouseout: () => {
            if (estadoSelecionado === layer) {
              layer.setStyle(estiloEstadoAtivo);
            } else {
              layer.setStyle(estadoSelecionado ? estiloEstadoApagado : estiloEstadoPadrao);
            }
          },
          click: (e) => {
            L.DomEvent.stopPropagation(e);
            if (e.originalEvent && e.originalEvent.detail > 1) return;
            clearTimeout(clickEstadoTimer);
            clickEstadoTimer = setTimeout(() => {
              if (estadoSelecionado === layer) {
                limparSelecaoEstado(true);
              } else {
                selecionarEstado(layer, feature);
              }
            }, 260);
          },
          dblclick: () => {
            clearTimeout(clickEstadoTimer);
          }
        });
      }
    }).addTo(map);
    camadaEstados.bringToBack();
  })
  .catch(erro => console.error('Erro ao carregar estados:', erro));

const camadaPinos = L.featureGroup().addTo(map);

const estiloPino = {
  radius: 4,
  stroke: false,
  fillColor: '#ffbd94',
  fillOpacity: OPACIDADE_NEVOA
};

const corPorVisibilidade = {
  'Excelente': '#4da3ff',
  'Boa': '#35d07f',
  'Moderada': '#f2d43d',
  'Baixa': '#ff8c32',
  'Muito Baixa': '#ff4d4d',
  'Não sei informar': '#9aa4b8'
};

function estiloDoPino(visibilidade) {
  return { ...estiloPino, fillColor: corPorVisibilidade[visibilidade] || corPorVisibilidade['Não sei informar'] };
}

// Tamanho e opacidade dos pinos acompanham o zoom
function ajustarPinos() {
  const z = map.getZoom();
  const t = Math.max(0, Math.min(1, (z - 4) / 10)); // 0 (longe) → 1 (perto)
  const raio = Number((2.5 + 5.5 * t).toFixed(1));
  estiloPino.radius = raio;
  camadaPinos.eachLayer(layer => {
    if (layer.setRadius) layer.setRadius(raio);
  });
  atualizarOpacidadePinos();
}
map.on('zoomend', ajustarPinos);
ajustarPinos();

let popupAberto = null;

function ajustarAlturaPopup() {
  if (!popupAberto) return;
  const el = popupAberto.getElement();
  const conteudo = el && el.querySelector('.leaflet-popup-content');
  if (!conteudo) return;

  const z = map.getZoom();
  const t = Math.max(0, Math.min(1, (z - 4) / 6)); // 0 (longe) → 1 (perto)
  const alturaPorZoom = Math.round(200 + 180 * t);

  const pt = map.latLngToContainerPoint(popupAberto.getLatLng());
  const espacoAcima = Math.max(140, Math.floor(pt.y - 56));
  const limiteContainer = Math.max(140, map.getSize().y - 90);

  conteudo.style.maxHeight = Math.min(alturaPorZoom, espacoAcima, limiteContainer) + 'px';
  popupAberto.update();
}

map.on('popupopen', (e) => {
  popupAberto = e.popup;
  map.getContainer().classList.add('popup-open');
  ajustarAlturaPopup();
});

map.on('popupclose', () => {
  popupAberto = null;
  map.getContainer().classList.remove('popup-open');
});

map.on('zoomend', ajustarAlturaPopup);



const geocoderCtrl = L.Control.geocoder({
  defaultMarkGeocode: false,
  placeholder: "Pesquisar cidade, rua ou local...",
  errorMessage: "Endereço não encontrado.",
  geocoder: L.Control.Geocoder.nominatim({ geocodingQueryParams: { countrycodes: 'br' } })
})
.on('markgeocode', (e) => {
  limparSelecaoEstado(false);
  map.fitBounds(e.geocode.bbox);
})
.addTo(map);

(function syncGeocoderMobile() {
  const geoEl = geocoderCtrl.getContainer();
  const slotMobile = document.getElementById('mobile-search-slot');
  const cornerDesktop = document.querySelector('#map-container .leaflet-top.leaflet-right');
  const mq = matchMedia('(max-width: 640px)');

  function atualizarPosicao() {
    if (!geoEl || !slotMobile || !cornerDesktop) return;
    if (mq.matches) {
      slotMobile.appendChild(geoEl);
      geoEl.classList.add('leaflet-control-geocoder-expanded');
    } else {
      cornerDesktop.appendChild(geoEl);
    }
  }
  atualizarPosicao();
  mq.addEventListener('change', atualizarPosicao);
})();

let circuloUsuario = null;
const ControleLocalizacao = L.Control.extend({
  options: { position: 'topleft' },
  onAdd: function () {
    const btn = L.DomUtil.create('button', 'btn-localizacao');
    btn.textContent = 'Minha localização';
    btn.title = 'Ir para onde estou agora';
    L.DomEvent.disableClickPropagation(btn);
    btn.onclick = function () {
      btn.textContent = 'Localizando...';
      map.locate({ setView: false, enableHighAccuracy: true });
    };
    return btn;
  }
});
map.addControl(new ControleLocalizacao());

const btnLocMobile = document.getElementById('btn-loc-mobile');
if (btnLocMobile) {
  btnLocMobile.addEventListener('click', function () {
    btnLocMobile.textContent = 'Localizando...';
    map.locate({ setView: false, enableHighAccuracy: true });
  });
}

map.on('locationfound', function (e) {
  const btn = document.querySelector('.btn-localizacao');
  if (btn) btn.textContent = 'Minha localização';
  if (btnLocMobile) btnLocMobile.textContent = 'Minha localização';
  if (!brasilBounds.contains(e.latlng)) {
    alert("Sua localização atual está fora dos limites do Brasil.");
    return;
  }
  limparSelecaoEstado(false);
  if (circuloUsuario) map.removeLayer(circuloUsuario);
  map.flyTo(e.latlng, 16);
  circuloUsuario = L.circleMarker(e.latlng, {
    radius: 8, fillColor: "#15c7f9", color: "#fff", weight: 2, opacity: 1, fillOpacity: 0.9
  }).addTo(map).bindPopup("<b>Você está aqui!</b><br><small>Dê dois cliques no mapa para registrar este local.</small>").openPopup();
});

map.on('locationerror', function () {
  const btn = document.querySelector('.btn-localizacao');
  if (btn) btn.textContent = 'Minha localização';
  if (btnLocMobile) btnLocMobile.textContent = 'Minha localização';
  alert("Não foi possível acessar sua localização. Verifique se você permitiu o acesso no navegador.");
});

function contemHtmlOuPayloadInvalido(texto) {
  if (!texto) return false;
  return /<[^>]*>|javascript:|on\w+\s*=|https?:\/\/|www\.|&#|\x00/i.test(texto);
}

function escaparHTML(texto) {
  if (!texto) return "";
  return texto.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
              .replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}

function formatarBooleano(valor) {
  if (valor === true) return 'Sim';
  if (valor === false) return 'Não';
  return 'Não informado';
}

function montarBalao(d) {
  const veioDeMapaPublico =
    d.locationType == null &&
    d.isSafe == null &&
    d.easyAccess == null &&
    !d.uapSighting &&
    !d.significantMoment &&
    !d.observedAt;

 if (veioDeMapaPublico) {
    return `
      <h3>${escaparHTML(d.name) || "Local sem nome"}</h3>
      <div style="line-height: 1.5;">
        <b>Visibilidade:</b> ${escaparHTML(d.starVisibility) || 'Não informada'}
        <p class="aviso-publico">
          Local puxado de mapas públicos. A segurança e a facilidade de acesso não foram verificadas, recomenda-se pesquisar antes.
        </p>
        <hr>
        <div style="font-size: 11px; text-align: right; opacity: .75;">
          ${d.createdAt ? `Adicionado em: ${new Date(d.createdAt).toLocaleString('pt-BR')}<br>` : ''}
          Lat: ${Number(d.latitude).toFixed(4)} | Lng: ${Number(d.longitude).toFixed(4)}
        </div>
      </div>`;
  }

  let avistamento = 'Não';
  if (d.uapSighting) {
    const quando = d.uapSightingDateTime ? new Date(d.uapSightingDateTime).toLocaleString('pt-BR') : 'Data não informada';
    avistamento = `<span style="color:#ffbd94; font-weight:700;">SIM 🛸</span><br><small>(${escaparHTML(quando)})</small>`;
  }

  const tipoLocal = escaparHTML(d.locationType) || 'Não informado';

  return `
    <h3>${escaparHTML(d.name) || "Local sem nome"}</h3>
    <div style="line-height: 1.5;">
      <b>Tipo:</b> ${tipoLocal}<br>
      <b>Seguro:</b> ${formatarBooleano(d.isSafe)} | <b>Acesso fácil:</b> ${formatarBooleano(d.easyAccess)}<br>
      <b>Visibilidade:</b> ${escaparHTML(d.starVisibility)}<br>
      ${d.observedAt ? `<b>Observado em:</b> ${new Date(d.observedAt).toLocaleDateString('pt-BR')}<br>` : ''}
      <b>Avistamento OVNI/UAP:</b> ${avistamento}
      <hr>
      <b>Momento especial:</b><br>
      <i>"${escaparHTML(d.significantMoment) || "Nenhum registro especial."}"</i>
      <hr>
      <div style="font-size: 11px; text-align: right; opacity: .75;">
        Adicionado em: ${new Date(d.createdAt).toLocaleString('pt-BR')}<br>
        Lat: ${Number(d.latitude).toFixed(4)} | Lng: ${Number(d.longitude).toFixed(4)}
      </div>
    </div>`;
}

let marcadorTemporario = null;

map.on('click', (e) => {
  if (!estadoSelecionado || popupAberto) return;
  if (e.originalEvent && e.originalEvent.detail > 1) return;
  clearTimeout(clickEstadoTimer);
  clickEstadoTimer = setTimeout(() => {
    limparSelecaoEstado(true);
  }, 260);
});

map.on('dblclick contextmenu', function (e) {
  clearTimeout(clickEstadoTimer);
  const lat = e.latlng.lat;
  const lng = e.latlng.lng;

  if (!brasilBounds.contains(e.latlng)) {
    alert("Local fora dos limites do Brasil.");
    return;
  }
  if (marcadorTemporario) camadaPinos.removeLayer(marcadorTemporario);
  marcadorTemporario = L.circleMarker([lat, lng], { ...estiloPino, fillOpacity: OPACIDADE_ATIVA }).addTo(camadaPinos);

  const formulario = `
    <h3>Novo registro de local</h3>
    <input type="text" id="hp_check" class="hp-trap" tabindex="-1" autocomplete="off">

    <label class="form-label">Nome do local (opcional):</label>
    <input type="text" id="nome_local" class="form-input" maxlength="80" placeholder="Ex: Morro da Cruz">

    <label class="form-label">Tipo de localização:</label>
    <select id="tipo_local" class="form-select">
      <option value="Morro">Morro — Elevação natural do terreno</option>
      <option value="Planície">Planície — Área predominantemente plana</option>
      <option value="Planalto">Planalto — Área elevada</option>
      <option value="Montanha/Serra">Montanha/Serra — Grandes elevações</option>
      <option value="Vale">Vale — Área mais baixa</option>
      <option value="Praia/Litoral">Praia/Litoral — Área costeira</option>
      <option value="Mirante">Mirante — Vista aberta</option>
      <option value="Campo Aberto">Campo aberto</option>
      <option value="Área Urbana">Área urbana</option>
      <option value="Outro">Outro</option>
      <option value="">Não sei informar</option>
    </select>

    <label class="form-label">O local é seguro?</label>
    <input type="radio" name="seguro" value="Sim" id="seguro_sim"> <label for="seguro_sim">Sim</label>
    <input type="radio" name="seguro" value="Não" id="seguro_nao"> <label for="seguro_nao">Não</label>
    <input type="radio" name="seguro" value="Não sei" id="seguro_nao_sei" checked> <label for="seguro_nao_sei">Não sei dizer</label>

    <label class="form-label">O acesso é fácil?</label>
    <input type="radio" name="acesso" value="Sim" id="acesso_sim"> <label for="acesso_sim">Sim</label>
    <input type="radio" name="acesso" value="Não" id="acesso_nao"> <label for="acesso_nao">Não</label>
    <input type="radio" name="acesso" value="Não sei" id="acesso_nao_sei" checked> <label for="acesso_nao_sei">Não sei dizer</label>

    <label class="form-label">Visibilidade das estrelas:</label>
    <select id="visibilidade" class="form-select">
      <option value="Excelente">Excelente — Via Láctea visível</option>
      <option value="Boa">Boa — Muitas estrelas</option>
      <option value="Moderada">Moderada — Alguma poluição luminosa</option>
      <option value="Baixa">Baixa — Poucas estrelas</option>
      <option value="Muito Baixa">Muito baixa — Encoberto/Iluminado</option>
      <option value="Não sei informar">Não sei informar</option>
    </select>

    <label class="form-label">Quando você observou o céu? (opcional)</label>
    <input type="date" id="data_observacao" class="form-input">
    <small style="opacity:.7;">Deixe em branco se foi agora. Pode ser uma data aproximada.</small>

    <label class="form-label">Houve avistamento de OVNI / UAP?</label>
    <input type="radio" name="ovni" value="Sim" id="ovni_sim"> <label for="ovni_sim">Sim</label>
    <input type="radio" name="ovni" value="Não" id="ovni_nao" checked> <label for="ovni_nao">Não</label>

    <label class="form-label">Se sim, quando ocorreu?</label>
    <input type="datetime-local" id="data_ovni" class="form-input">

    <label class="form-label">Momento significante (opcional):</label>
    <textarea id="momento" class="form-textarea" rows="3" maxlength="300" placeholder="Ex: Acampamento com amigos..."></textarea>

    <button class="btn-salvar" onclick="salvarPonto(${lat}, ${lng})">Salvar informações</button>`;

  const isDesktop = window.matchMedia('(min-width: 768px)').matches;
  const popupForm = L.popup({
    maxWidth: 320,
    maxHeight: isDesktop
      ? Math.min(380, map.getSize().y - 200)
      : Math.max(200, Math.min(420, map.getSize().y - 110)),
    autoPanPaddingTopLeft: isDesktop ? L.point(20, 170) : L.point(10, 10),
    autoPanPaddingBottomRight: L.point(20, 20)
  }).setContent(formulario);

  marcadorTemporario.bindPopup(popupForm).openPopup();
  marcadorTemporario.on('popupclose', function () {
    if (marcadorTemporario) {
      camadaPinos.removeLayer(marcadorTemporario);
      marcadorTemporario = null;
    }
  });
});

function pegarValorRadio(nomeDoGrupo) {
  for (const opcao of document.getElementsByName(nomeDoGrupo)) {
    if (opcao.checked) return opcao.value;
  }
  return "Não informado";
}

function parseRadioBooleano(nomeDoGrupo) {
  const valor = pegarValorRadio(nomeDoGrupo);
  if (valor === 'Sim') return true;
  if (valor === 'Não') return false;
  return null;
}

function salvarPonto(lat, lng) {
  if (document.getElementById('hp_check').value !== "") {
    camadaPinos.removeLayer(marcadorTemporario);
    marcadorTemporario = null;
    return;
  }
  if (!brasilBounds.contains([lat, lng])) {
    alert("Coordenadas fora do Brasil não são permitidas.");
    return;
  }

  const nomeLocal = document.getElementById('nome_local').value.trim();
  const momento = document.getElementById('momento').value.trim();
  const ovni = pegarValorRadio('ovni');
const dataOvniInput = document.getElementById('data_ovni').value;
  const dataObsInput = document.getElementById('data_observacao').value;

  if (dataObsInput && new Date(dataObsInput + 'T12:00:00') > new Date()) {
    alert("A data da observação não pode estar no futuro.");
    return;
  }

  if (contemHtmlOuPayloadInvalido(nomeLocal) || contemHtmlOuPayloadInvalido(momento)) {
    alert("Envio bloqueado: Não é permitido inserir códigos HTML, tags (< >), scripts ou links nos campos.");
    return;
  }

  const dadosParaAPI = {
    latitude: lat,
    longitude: lng,
    name: nomeLocal,
    locationType: document.getElementById('tipo_local').value || null,
    isSafe: parseRadioBooleano('seguro'),
    easyAccess: parseRadioBooleano('acesso'),
    starVisibility: document.getElementById('visibilidade').value,
    observedAt: dataObsInput ? new Date(dataObsInput + 'T12:00:00').toISOString() : null,
    uapSighting: ovni === 'Sim',
    uapSightingDateTime: ovni === 'Sim' && dataOvniInput ? new Date(dataOvniInput).toISOString() : null,
    significantMoment: momento,
    createdAt: new Date().toISOString()
  };

  const jsonString = JSON.stringify(dadosParaAPI);
  const tamanhoBytes = new Blob([jsonString]).size;
  if (tamanhoBytes > MAX_PAYLOAD_BYTES) {
    alert(`Payload bloqueado: O tamanho do JSON (${tamanhoBytes} bytes) excede o limite de ${MAX_PAYLOAD_BYTES} bytes.`);
    return;
  }

  const btnSalvar = document.querySelector('.btn-salvar');
  if (btnSalvar) {
    btnSalvar.disabled = true;
    btnSalvar.textContent = 'Salvando...';
  }

  fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: jsonString
  })
  .then(r => {
    if (r.status === 429) {
      const segundos = Number(r.headers.get('X-Rate-Limit-Retry-After-Seconds'));
      const minutos = segundos > 0 ? Math.ceil(segundos / 60) : 3;
      throw new Error(`RATE_LIMIT:${minutos}`);
    }
    if (!r.ok) {
      throw new Error('Erro ao salvar no banco.');
    }
    return r.json();
  })
  .then(() => {
    camadaPinos.removeLayer(marcadorTemporario);
    marcadorTemporario = null;
    L.circleMarker([lat, lng], {
      ...estiloDoPino(dadosParaAPI.starVisibility),
      fillOpacity: opacidadeDoPino(lat, lng)
    })
      .addTo(camadaPinos)
      .bindPopup(montarBalao(dadosParaAPI))
      .openPopup();
  })
  .catch(erro => {
    console.error(erro);
    if (btnSalvar) {
      btnSalvar.disabled = false;
      btnSalvar.textContent = 'Salvar informações';
    }
    // TODO: o ramo RATE_LIMIT só dispara quando o backend envia o header CORS no 429.
    // Hoje o 429 sai sem Access-Control-Allow-Origin e o fetch falha antes (cai no else).
    // Para mostrar o tempo exato de espera: registrar o CorsFilter com FilterRegistrationBean
    // (setOrder(Ordered.HIGHEST_PRECEDENCE)) no WebConfig.java, antes do Bucket4j.
    if (erro.message && erro.message.startsWith('RATE_LIMIT:')) {
      const minutos = erro.message.split(':')[1];
      alert(`Você já registrou 3 pontos seguidos. Aguarde cerca de ${minutos} minuto(s) para adicionar outro.`);
    } else {
      alert("Não foi possível salvar o ponto agora. Se você adicionou vários pontos seguidos, aguarde alguns minutos e tente de novo.");
    }
  });
}

function carregarPontosDoBanco() {
  fetch(API_URL)
    .then(r => {
      if (!r.ok) throw new Error('Erro ao buscar os pontos.');
      return r.json();
    })
    .then(lista => lista.forEach(p => {
      L.circleMarker([p.latitude, p.longitude], {
        ...estiloDoPino(p.starVisibility),
        fillOpacity: opacidadeDoPino(p.latitude, p.longitude)
      })
        .on('click', L.DomEvent.stopPropagation)
        .addTo(camadaPinos)
        .bindPopup(montarBalao(p));
    }))
    .catch(erro => console.error("Erro ao carregar o mapa inicial:", erro));
}

carregarPontosDoBanco();

const recalcularMapa = () => map.invalidateSize({ animate: false });

window.addEventListener('resize', recalcularMapa);
window.addEventListener('orientationchange', () => setTimeout(recalcularMapa, 250));
window.addEventListener('load', recalcularMapa);
requestAnimationFrame(recalcularMapa);

const mapEl = document.getElementById('map-container');
if (mapEl && 'ResizeObserver' in window) {
  new ResizeObserver(recalcularMapa).observe(mapEl);
}

// ===== TOGGLE SWITCH DA LUA (CLIQUE OU DESLIZE SUAVE) =====
(function iniciarSlideLua() {
  const trilha = document.getElementById('slide-explorar');
  if (!trilha) return;
  const lua = trilha.querySelector('.lua-toggle');

  let arrastando = false;
  let bloqueado = false;
  let inicioX = 0;
  let deslocamento = 0;
  let moveu = false;

  const maxDeslocamento = () => Math.max(0, trilha.clientWidth - lua.offsetWidth - 4);

  function aplicarPosicao(x) {
    const max = maxDeslocamento();
    deslocamento = Math.max(0, Math.min(x, max));
    const progresso = max ? deslocamento / max : 0;
    lua.style.transform = `translateX(${deslocamento}px) rotate(${progresso * 35}deg)`;
  }

  function resetar() {
    bloqueado = false;
    trilha.classList.remove('arrastando', 'ativo');
    trilha.setAttribute('aria-checked', 'false');
    aplicarPosicao(0);
  }

  function concluir() {
    if (bloqueado) return;
    bloqueado = true;
    const max = maxDeslocamento();
    trilha.classList.remove('arrastando');
    trilha.classList.add('ativo');
    trilha.setAttribute('aria-checked', 'true');
    aplicarPosicao(max);
    setTimeout(() => {
      abrirTela('mapa');
      setTimeout(resetar, 300);
    }, 750);
  }

  trilha.addEventListener('pointerdown', (e) => {
    if (bloqueado) return;
    arrastando = true;
    moveu = false;
    inicioX = e.clientX - deslocamento;
    trilha.classList.add('arrastando');
    trilha.setPointerCapture(e.pointerId);
  });

  trilha.addEventListener('pointermove', (e) => {
    if (!arrastando) return;
    const novoX = e.clientX - inicioX;
    if (Math.abs(novoX - deslocamento) > 3) moveu = true;
    aplicarPosicao(novoX);
  });

  function finalizar() {
    if (!arrastando) return;
    arrastando = false;
    const max = maxDeslocamento();
    if (!moveu || deslocamento >= max * 0.5) {
      concluir();
    } else {
      resetar();
    }
  }

  trilha.addEventListener('pointerup', finalizar);
  trilha.addEventListener('pointercancel', resetar);
  trilha.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      concluir();
    }
  });
})();

const hashInicial = location.hash.replace('#', '');
abrirTela(hashInicial || 'inicio', false);