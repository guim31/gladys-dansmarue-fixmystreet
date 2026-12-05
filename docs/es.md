# DansMaRue / FixMyStreet

Esta integración trae a Gladys los avisos de la vía pública hechos alrededor de su casa: basura,
grafitis, objetos abandonados, baches, farolas averiadas… Hay dos fuentes disponibles:

- **DansMaRue**, la aplicación de avisos del Ayuntamiento de París, a través de sus datos abiertos;
- **FixMyStreet** (mySociety, Reino Unido), o cualquier otro servidor municipal que hable **Open311**
  (GeoReport v2).

Gladys obtiene un dispositivo con el número de avisos de los últimos 7 y 30 días en el radio, el
último, y un contador por tipo seguido. Un disparador de escena se lanza con cada nuevo aviso, una
acción de escena lee las cifras en una frase, y un widget del panel lista los últimos avisos. La
integración solo lee: nunca presenta un aviso.

Sin afiliación con el Ayuntamiento de París ni con mySociety.

## Requisitos

- Gladys Assistant 5.3.0 o posterior.
- Acceso a Internet desde Gladys: la integración lee `opendata.paris.fr` o el servidor Open311 por
  HTTPS. Sin cuenta ni clave.
- Una ubicación para su casa en Gladys (**Ajustes → Casas**), o coordenadas introducidas en la
  configuración.

## Configuración

Instale la integración (**Integraciones → Instalar desde GitHub**, dirección
`https://github.com/guim31/gladys-dansmarue-fixmystreet`), abra su pestaña **Configuración** y
rellene:

| Campo                       | Efecto                                                                                                                      |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Fuente                      | **DansMaRue (París)** o **FixMyStreet / Open311**.                                                                          |
| Servidor Open311            | Solo Open311: la dirección del `requests.json`, con su `jurisdiction_id` si hace falta. FixMyStreet por defecto.            |
| Latitud / longitud          | Deje ambos vacíos para usar la ubicación de su casa. Punto o coma decimal.                                                  |
| Radio                       | De 100 m a 5 km. En París, 500 m ya suman cientos de avisos al mes. Por defecto: 500 m.                                     |
| Tipos DansMaRue seguidos    | Solo DansMaRue. Vacío: todos los tipos. Cada tipo elegido filtra los avisos y tiene su contador de 30 días.                 |
| Categorías Open311 seguidas | Solo Open311: palabras de la categoría (`pothole, fly-tip`), 8 como máximo. Cada palabra filtra y tiene su contador.        |
| Intervalo de actualización  | De 15 minutos a 3 horas. Por defecto: 30 minutos.                                                                           |
| Idioma de los nombres       | Idioma de los nombres del dispositivo y de las funciones, del último aviso y de los textos de escena. Por defecto: francés. |

Guarde y cree el dispositivo en la pestaña **Descubrir**. Cambiar el radio, los tipos o el centro
conserva el dispositivo: sus contadores se leen de nuevo desde cero, sin lanzar el disparador.

## Dispositivos

Un dispositivo, con el nombre de la fuente:

| Función            | Tipo     | Valor                                                                     |
| ------------------ | -------- | ------------------------------------------------------------------------- |
| Avisos (7 días)    | Contador | Avisos de los últimos 7 días en el radio.                                 |
| Avisos (30 días)   | Contador | Avisos de los últimos 30 días en el radio.                                |
| Último aviso       | Texto    | Tipo, dirección, fecha y distancia del aviso más reciente.                |
| Fecha de los datos | Texto    | Solo DansMaRue: el día más reciente de los datos (tres meses de retraso). |
| _Tipo_ (30 d)      | Contador | Uno por tipo DansMaRue o palabra Open311 seguidos.                        |

El dispositivo lo actualiza la propia integración (sin sondeo por parte de Gladys).

## Widget

**Avisos de la vía pública** muestra el número de avisos de los últimos 7 días, los 8 más recientes
con fecha, distancia y dirección (toque una fila para ver el detalle y, en FixMyStreet, el enlace al
aviso), y la fuente con un botón hacia su sitio. Un ajuste oculta la fuente y el botón.

## Disparador de escena

**Nuevo aviso cerca** se lanza una vez por cada aviso no visto antes dentro del radio. El filtro
opcional **Tipo** conserva un tipo DansMaRue (los avisos Open311 son todos «Otro»). Variables: la
fuente, el tipo, el detalle, la dirección, la fecha, la distancia en metros, un resumen y la página
de FixMyStreet.

La primera lectura tras la instalación o un cambio de zona no lanza nada: solo aprende lo que ya
existe.

## Acción de escena

**Avisos: leer las cifras** devuelve `text` (una frase: «12 avisos en 7 días y 48 en 30 días en un
radio de 500 m. El último: …»), `count_7d` y `count_30d`. Falla, en rojo, cuando aún no se ha podido
leer nada.

## Ejemplos de escenas

- Cuando llegue un nuevo aviso de tipo **Alumbrado y electricidad**, enviar un mensaje con el
  resumen.
- Cada lunes a las 8:00, ejecutar la acción de escena y enviar su `text` por mensaje.

## Solución de problemas

- **«Sin centro para el radio»**: indique la ubicación de su casa en **Ajustes → Casas**, o
  introduzca coordenadas.
- **«La dirección Open311 no es válida»**: introduzca la dirección completa del `requests.json`,
  empezando por `https://`.
- **Los contadores siguen vacíos con Open311**: la integración lee primero el historial de los
  últimos 30 días (una hora aprox. en FixMyStreet). Los contadores aparecen cuando se ha leído
  entero.
- **Nada nuevo durante días con DansMaRue**: es normal. Los datos se publican con tres meses de
  retraso, una vez al día.
- Registros: **Integraciones → DansMaRue / FixMyStreet → Registros**. Ponga `LOG_LEVEL=debug` para
  ver cada ciclo.

## Límites

- **DansMaRue lleva tres meses de retraso**: el Ayuntamiento de París publica sus avisos «a D − 3
  meses». Las ventanas de 7 y 30 días terminan en el día más reciente de los datos, mostrado por la
  función «Fecha de los datos», y el disparador se lanza cuando aparece un nuevo día de datos. Indica
  lo que se avisó en su calle, no lo que pasa hoy. Solo París. Los avisos se fechan por día, sin
  hora.
- **Open311 no tiene filtro geográfico**: la integración lee todos los avisos del servidor (unos
  2.500 al día en FixMyStreet) y conserva los del radio. Lee con moderación (una página por ciclo,
  unas pocas a la vez para el historial) y hace una pausa cuando el servidor lo pide.
- El estado de un aviso (abierto, reparado) es el del momento en que se leyó; no se sigue.
- Las posiciones son las de quienes avisan: un aviso a pocos metros del borde del radio puede
  quedarse fuera, o al revés.

## Créditos

- Datos de DansMaRue: [Ville de Paris](https://opendata.paris.fr/explore/dataset/dans-ma-rue/),
  licencia Open Database License (ODbL).
- FixMyStreet: [mySociety](https://www.fixmystreet.com/), a través de su API Open311 pública.
- Logotipos: DansMaRue (Ville de Paris, de su aplicación libre) y FixMyStreet (mySociety, de su
  repositorio libre), usados para nombrar las fuentes.
