# ePub2Twine

> Conversor y editor interactivo para transformar libros EPUB en librojuegos y relatos interactivos en formato **Twine / SugarCube (HTML ejecutable)**, o escribir historias interactivas desde cero con árbol de decisiones visual, autoguardado en la nube y personalización multimedia.

---

## 🌟 Características principales

- **Conversión Inteligente de EPUB**:
  - **Modo Párrafos (Librojuegos)**: Segmentación párrafo a párrafo manteniendo decisiones, enlaces y numeración de saltos.
  - **Modo Páginas (Novelas / Visuales)**: Mapeo de capítulos o páginas continuas con tipografía ajustable e inserción de imágenes.
- **Escribir Historias desde Cero**:
  - Editor visual para redactar ramificaciones de texto sin necesidad de un archivo EPUB previo.
  - Generación de pasajes con enlaces automáticos `[[Texto de opción|Destino]]`.
- **Mapa de Decisiones Interactivo (Graph View)**:
  - Visualización del grafo de nodos de la historia en tiempo real con detección de saltos, enlaces rotos y ramas huérfanas.
- **Personalización y Multimedia**:
  - Inserción de música de fondo (BGM) en bucle y efectos de sonido en clics.
  - Temas visuales integrados (Papiro clásico, Fantasía oscura, Minimalista, Cyberpunk, etc.).
  - Sistema de guardado y carga de partidas persistente para los lectores.
- **Exportación en un solo archivo**:
  - Exportación directa a HTML autónomo listo para jugar en cualquier navegador (móvil, tablet o PC) sin necesidad de internet ni servidores.
- **Autenticación y Sincronización en la Nube**:
  - Inicio de sesión con Google o Email/Contraseña.
  - Persistencia de proyectos en Firebase Firestore con sincronización en tiempo real.
  - Panel de administración para gestión de usuarios y cumplimiento de privacidad (RGPD).

---

## 🚀 Cómo ejecutar el proyecto en local

### Requisitos previos
- [Node.js](https://nodejs.org/) (versión 18 o superior recomendada)
- `npm`, `pnpm` o `yarn`

### Instalación

1. Clona este repositorio o descarga el código fuente:
   ```bash
   git clone https://github.com/TU-USUARIO/TU-REPOSITORIO.git
   cd TU-REPOSITORIO
   ```

2. Instala las dependencias:
   ```bash
   npm install
   ```

3. Configuración de Firebase (Opcional si usas las funciones en la nube):
   - El archivo `firebase-applet-config.json` contiene la configuración de cliente para Firebase.
   - Si creas tu propio proyecto de Firebase, puedes copiar `firebase-applet-config.example.json` a `firebase-applet-config.json` con tus credenciales.

4. Inicia el servidor de desarrollo:
   ```bash
   npm run dev
   ```
   Abre [http://localhost:3000](http://localhost:3000) o la URL mostrada en la terminal para interactuar con la aplicación.

5. Para compilar para producción:
   ```bash
   npm run build
   ```

---

## 🛠️ Tecnologías utilizadas

- **Frontend**: [React 19](https://react.dev/), [TypeScript](https://www.typescriptlang.org/), [Tailwind CSS](https://tailwindcss.com/)
- **Empaquetador**: [Vite](https://vitejs.dev/)
- **Iconografía**: [Lucide React](https://lucide.dev/)
- **Descompresión de EPUB**: [JSZip](https://stuk.github.io/jszip/)
- **Backend & Cloud**: [Firebase](https://firebase.google.com/) (Authentication & Cloud Firestore)

---

## 🔒 Seguridad y Configuración de Firebase

- Las credenciales que figuran en `firebase-applet-config.json` corresponden a la API de cliente público de Firebase.
- La seguridad y el control de acceso a los datos están blindados en el servidor mediante las reglas de seguridad de Firestore contenidas en el archivo `firestore.rules`.
- Si vas a desplegar en producción propia, recuerda configurar restricciones de dominio en [Google Cloud Console](https://console.cloud.google.com/apis/credentials) para autorizar únicamente tus dominios de producción y `localhost`.

---

## 📄 Licencia

Este proyecto está bajo la licencia MIT. Puedes usarlo, modificarlo y distribuirlo libremente.
