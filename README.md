# Proyecto Final: Sistema de Chat RPC con ZeroC Ice

Este proyecto consiste en la migración de un sistema de chat a una arquitectura basada en **RPC (Remote Procedure Call)** utilizando el middleware **ZeroC Ice**. El sistema permite la comunicación en tiempo real entre un cliente web y un servidor Java mediante **WebSockets**.

##  Integrantes
- **Kevin Cifuentes**

##  Descripción del Sistema

El sistema está dividido en dos componentes principales:

1.  **Servidor (Backend)**: Desarrollado en **Java**. Gestiona la lógica de negocio, la persistencia de datos (SQLite) y la distribución de mensajes. Actúa como el servidor Ice.
2.  **Cliente (Frontend)**: Desarrollado en **HTML5, CSS3 y JavaScript (Vanilla)**. Utiliza la librería `ice` para JavaScript (Ice.js) para comunicarse con el servidor directamente desde el navegador a través de WebSockets.

### Flujo de Comunicación y Arquitectura

La comunicación sigue el patrón **Cliente-Servidor** con **Callbacks** (Patrón Delegado) para notificaciones en tiempo real:

1.  **Establecimiento de Conexión**:
    *   El cliente web inicializa el runtime de Ice y establece una conexión **WebSocket (`ws`)** al puerto `10000` del servidor.
    *   Se utiliza un proxy `ChatService` para invocar métodos en el servidor.

2.  **Registro y Callbacks (Patrón Delegado)**:
    *   Al registrarse, el cliente crea un **Object Adapter** local y expone un objeto `ChatClient` (implementación de la interfaz `ChatClient` definida en Slice).
    *   El cliente envía una referencia de este objeto (proxy) al servidor mediante el método `register`.
    *   El servidor almacena este proxy, permitiéndole invocar métodos en el cliente (como `receiveMessage`) de forma asíncrona cuando ocurren eventos (mensajes nuevos).

3.  **Intercambio de Mensajes y Audio**:
    *   **Texto**: Se envían como estructuras de datos definidas en Slice.
    *   **Audio**: Se capturan mediante la API `MediaRecorder` del navegador, se convierten a arreglos de bytes y se transmiten vía RPC. El servidor los almacena en disco y distribuye la referencia o el contenido a los destinatarios.

4.  **Persistencia**:
    *   Todos los usuarios, grupos y mensajes se almacenan en una base de datos **SQLite** (`chatapp.db`) para garantizar la persistencia entre reinicios.

## 🛠️ Requisitos Previos

*   **Java JDK 23** (o superior).
*   **Node.js** (v16+ recomendado) y **npm**.
*   **ZeroC Ice 3.7** (para las herramientas `slice2java` y `slice2js`).

## 📂 Estructura del Proyecto

*   `slice/`: Contiene el archivo `Chat.ice` (Definición de la interfaz IDL).
*   `app/`: Proyecto Gradle (Java).
    *   `src/main/java/org/chatapp/server/`: Lógica del servidor (`ChatServiceImpl`, `IceServer`).
    *   `src/main/java/org/chatapp/db/`: Gestión de base de datos.
*   `web/`: Proyecto Webpack (JavaScript).
    *   `src/index.js`: Lógica del cliente, manejo del DOM y comunicación Ice.
    *   `generated/`: Código JavaScript generado por `slice2js`.

## 🚀 Instrucciones de Ejecución

### 1. Generación de Código (Slice)

Es necesario generar el código base (stubs/skeletons) antes de compilar.

**Para el Servidor (Java):**
Desde la raíz del proyecto:
```bash
slice2java --output-dir app/src/main/java slice/Chat.ice
```

**Para el Cliente (JavaScript):**
Desde la raíz del proyecto:
```bash
slice2js --output-dir web/generated slice/Chat.ice
```

### 2. Ejecutar el Servidor (Backend)

El servidor se iniciará en el puerto `10000`.

```bash
cd app
./gradlew run
```
*(En Windows, si usas PowerShell o CMD, usa `gradlew run` sin `./`)*

### 3. Ejecutar el Cliente (Frontend)

El cliente web se servirá en el puerto `9000`.

```bash
cd web
npm install  # Solo la primera vez
npm start
```

Abre tu navegador en: **http://localhost:9000**

## ✨ Funcionalidades Implementadas

*   ✅ **Registro de Usuarios**: Con persistencia de sesión.
*   ✅ **Chat Individual y Grupal**: Creación de grupos con selección múltiple de usuarios.
*   ✅ **Tiempo Real**: Actualización instantánea de mensajes mediante WebSockets y Callbacks de Ice.
*   ✅ **Historial**: Persistencia de mensajes en base de datos SQLite.
*   ✅ **Notas de Voz**: Grabación en navegador, envío, almacenamiento en servidor y reproducción.
*   ✅ **Privacidad**: Filtrado de historial para asegurar que los usuarios solo vean sus conversaciones.

---
**Proyecto Final - Computación en Internet 1**
Universidad Icesi - 2025-2