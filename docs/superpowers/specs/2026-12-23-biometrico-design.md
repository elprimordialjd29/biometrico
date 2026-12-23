# Biométrico para la perfumería: diseño
**Intención:** marcar entrada y salida en un celular fijo de la tienda y calcular las horas trabajadas. Evitar que uno marque por otro.

**Aprobado:** un celular fijo; reconocimiento de cara; botones Entrada/Salida; hora y foto por marcación;
PIN de respaldo (marcación señalada para revisar); varios turnos al día y turnos que pasan medianoche;
horas por día, semana y quincena; una salida faltante nunca inventa horas; correcciones con historial;
clave de administrador; reporte para Excel; funciona sin internet; copia en línea; consentimiento y borrado de datos.

**Agregado por el usuario:** no se registra una salida sin un ingreso abierto (tampoco el administrador); la pantalla de marcar muestra los ingresos y salidas del día.

**Agregado por el usuario:** los equipos se conectan con una clave dinámica de 6 números (5 minutos, un solo uso, 10 intentos fallidos la anulan). Solo funciona en el servidor propio. El código de 20 caracteres queda como respaldo opcional en Ajustes.

**Agregado por el usuario:** se entra con usuario y clave desde cualquier equipo y se registra el equipo como «usuarios» (solo marcar), «administrador» (solo consultar) o «usuarios y administrador». Se puede marcar en varios equipos a la vez: cada uno une sus datos con los del servidor antes de guardar. La clave no se envía al servidor. Los 6 números quedan solo para recuperar una clave olvidada.

**Agregado por el usuario:** logo de la tienda (Ajustes) y empleado más puntual del mes: primer ingreso del día contra su hora de ingreso, 5 minutos de tolerancia, mínimo 3 días; la foto solo se muestra con autorización.

**No incluye:** sueldos, recargos ni horas extra.

## Enfoques
1. **Celular fijo + cara (elegido).** Difícil marcar desde otro lugar; requiere dejar un equipo.
2. Cada empleado en su celular con huella + GPS: sin equipo extra, pero depende de cada celular.
3. Huella en celular compartido: descartado, el celular no dice de quién es la huella.

## Decisiones del constructor
- App web instalable, JavaScript sin framework; datos en IndexedDB del celular.
- Cara: @vladmandic/face-api, todo dentro del celular. Se guardan descriptores numéricos.
- Un turno cuenta en el día en que empezó. Un turno abierto por más de 16 h es "falta salida".
- Quincena: 1-15 y 16-fin de mes. Semana: lunes a domingo.
- La copia en línea va cifrada en el celular con un código de recuperación; no incluye las fotos de marcaciones.
- Las fotos de marcaciones se borran a los 60 días.
- Al retirar a un empleado se borran cara, fotos y PIN; nombre y horas se conservan para la nómina.

## Agregado por el usuario (2026-12-23)
Debe funcionar en Android, iOS, Windows y Mac. Una sola app web instalable (iOS 16.4 o superior; Chrome, Edge o Safari actuales).
Decisión del constructor: un solo equipo marca; los demás pueden abrirse en "solo consulta" con el código de recuperación.
Aclaración: el equipo que marca será el PC de la perfumería, con cámara web. El celular puede usarse en solo consulta.
