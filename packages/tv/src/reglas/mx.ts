/** México: portado de iptv-mx (listas.py). */
import type { ReglasPais } from './index.js';

const LUGARES = "aguascalientes chilpancingo villahermosa huauchinango guadalajara ojocaliente guanajuato california mexiquense tamaulipas cuernavaca hermosillo michoacan zacatecas monterrey matamoros chihuahua tapachula fresnillo cintalapa queretaro quintana monclova ensenada coahuila vallarta campeche irapuato saltillo veracruz mexicali noroeste culiacan mazatlan guerrero acapulco tlaxcala torreon pachuca nayarit noreste sinaloa sabinas jalisco yucatan uruapan nogales obregon cozumel reynosa sureste chiapas orizaba hidalgo tampico morelos cordoba tabasco tijuana morelia durango juarez mochis oaxaca tuxtla sierra zamora xalapa colima cancun potosi sonora puebla laguna merida toluca celaya edomex tamps tepic nuevo bajio cabos mich leon cdmx qroo baja luis ver zac roo yuc bcs san oax jal tab slp qro ags pue son gto sin sur bc nl";
const LOCAL = new RegExp(`\\b(${LUGARES.split(' ').join('|')})\\b`);
/** Indicativos XE/XH-TDT, universidades y sistemas estatales (TV UNAM, Once, 22, Catorce y Congreso sí son nacionales). */
const LOCAL_NOMBRE = /\bx[eh][a-z]{1,4}-?tdt|\b(tv ug|tv ujat|uacj|udg tv|tv buap|tele uv|unison tv|uaa tv|umtv|rcg|tvp |tv mar |tv cuatro|sipse|sistema michoacano|telemax|teleritmo|icrtv|iertbcs|sicom|tele 6|tele 4|tele 10|tv4 |canal 13 |canal 28|canal 44|canal 10 |canal 7 slp|nueve tv|15tv|b15 |psn|congreso de|transmedia|mvm noticias|tlaxcala tv|jalisco tv|mexiquense|tv guanajuato|el sonorense|tv independencia|tv libertad|super channel 12|multimedios (bajio|cdmx|ciudad|guadalajara|laguna|monterrey|puebla|saltillo)|canal 6 cdmx|rtq|asi sucede|cb tv|ultra tv|tele saltillo|tele yucatan|nayarit|california medios|lobo|vb media|turistik|teleplay|nrt |sqcs|tv uni|canal cultural|8ntv|c4 en alerta|enfoque de la sierra)/i;
const PREFIJO_AJENO = /^\s*(ar|co|bo|cl|pe|ec|ve|es|esp|us|usa|uy|py|gt|sv|hn|cr|pa|do|pr|cu|br|ni|en|fr|uk)\s*[:|]|^\s*eu\s/i;
const DE_ESPANA = /\b(antena 3|cuatro|telecinco|la ?sexta|24h tve|tve|la 1|la 2|clan|cocina andalucia|chiringuito|movistar|canal sur|telemadrid|tv3|cadena 3)\b/i;
const PAIS_AJENO = /guatemala|honduras|salvador|costa rica|panam[aá]|colombia|per[uú]\b|chile|argentin|venezuel|ecuador|bolivia|paraguay|uruguay|dominican|puerto rico/i;
const ID_AJENO = /\.(gt|hn|sv|cr|pa|co|pe|cl|ar|ve|ec|bo|py|uy|do|pr|es|ni|cu)$/;

export const MX: ReglasPais = {
  guia: { quitar: /\bde m[eé]xico\b/gi, apodos: { 14: 'catorce', 11: 'once', 2: 'lasestrellas', xew: 'lasestrellas' } },
  ruido: ['mx', 'mexico'],
  apodos: {"delasestrellas": "lasestrellas", "azteca1": "aztecauno", "5xhgc": "5", "5xhgctdt": "5", "adn40": "adnnoticias", "aztecaun": "aztecauno", "azteca71": "azteca7", "azteca": "aztecauno", "aztecauno11": "aztecauno", "11": "once", "tlnovelas": "tlnovelaslatinamerica"},
  apodosFinales: {"nforo": "foro", "eentertainment": "e", "nu9ve": "9", "nueve": "9", "tudnmexico": "tudn", "lasestrellasxew": "lasestrellas", "aztecaclic": "aztecaclick", "azclic": "aztecaclick", "azclick": "aztecaclick", "azclip": "aztecaclick", "beinsportsextran": "beinsportsxtran", "aztecainternl": "aztecainternacional", "mexiiaztecainter": "aztecainternacional", "frfrance24": "france24", "aldw": "dw", "bobesponjapantalonescuadrados": "bobesponja", "narutoenespanol": "naruto", "narutoespanol": "naruto", "az": "a"},
  sufijos: 'latinamerica|latinoamerica|latam|latino|latina|espanol|spanish|enespanol',
  prefijosSueltos: 'fr|al|mx|en|eu',
  nombres: {"france24": "France 24 Español", "dw": "DW Español", "euronews": "Euronews Español", "cgtn": "CGTN Español", "cartoonnetwork": "Cartoon Network", "bobesponja": "Bob Esponja", "cartoonito": "Cartoonito", "bitme": "bitMe", "aztecaclick": "Azteca Clic", "9": "Nu9ve"},
  generos: {"milenio": "Noticias", "teleformula": "Noticias", "telehit": "Música", "telehitplus": "Música", "telehiturbano": "Música", "bandamax": "Música", "mariavision": "Religiosos"},
  // Disney XD Latinoamérica cerró el 1-abr-2022: lo que circula con ese nombre es la señal de EUA.
  prefijosAfines: ['MXC', 'LAT'],
  fueraDeAddons: /\b(tecpan|televisa (mty|monterr?ey)|canal 4 televisa|canal 26|canal 6 plus|canal 8|canal 9|tabasque|tvt|maya ?vision|telediario|set television|canal 14 noticias|vision tv|tu clio|univision 24\/7|el salvador|rcn|mejijico|tyc|win sports|directv sports|sky sports f1)\b/i,
  cerrados: ["disneyxd"],
  esLocal: (n) => LOCAL.test(n) || LOCAL_NOMBRE.test(n),
  // Las señales para toda Latinoamérica llegan con id de EUA u otro país y sí van.
  esExtranjero: (n, id) => PREFIJO_AJENO.test(n) || DE_ESPANA.test(n) || PAIS_AJENO.test(n) || ID_AJENO.test(id),
  esDelPais: /mexic|méxic|🇲🇽|^mx\b|\bmx\s*[|:]/i,
  prioridad: ["lasestrellas", "5", "aztecauno", "azteca7", "imagen", "once", "22", "catorce", "multimedios", "adn", "milenio", "foro", "nmas", "aztecanoticias", "excelsior", "heraldo", "teleformula", "france24", "dw", "cnnenespanol", "tudn", "claro", "aztecadeportes", "espn", "foxsports", "tnt", "warner", "sony", "axn", "fx", "space", "universal", "star", "cinelatino", "goldenplus", "golden", "goldenedge", "goldenpremier", "depelicula", "cinecanal", "hbo", "distritocomedia", "cartoonnetwork", "discoverykids", "nickelodeon", "nickjr", "disneychannel", "disneyjr", "cartoonito", "bitme", "tooncast", "discovery", "history", "nationalgeographic", "animalplanet", "telehit", "bandamax", "tlnovelas", "unicable"],
  abiertos: ["22", "5", "9", "a", "adn", "azteca7", "aztecauno", "catorce", "imagen", "lasestrellas", "multimedios", "once"],
};
