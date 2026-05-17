const express = require('express');
const dotenv = require('dotenv');

dotenv.config();

const app = express();
// Se expande el límite para poder procesar los strings Base64 de las imágenes pegadas o subidas
app.use(express.json({ limit: '20mb' }));
app.use(express.static('public'));

// Clave de la API compartida desde el archivo .env
const API_KEY = process.env.IA_API_KEY || process.env.GEMINI_API_KEY;
const API_URL = "https://api.groq.com/openai/v1/chat/completions";

// Variable temporal expandida para almacenar toda la estructura del script/objeto para Roblox
let ultimoCodigoGenerado = {
    scriptName: "Script_AuraLuau",
    source: "",
    type: "Script" // Puede ser: Script, LocalScript, ModuleScript
};

// ==========================================
// ENDPOINTS DEL PUENTE DE CONEXIÓN A ROBLOX
// ==========================================

// Almacena el código, nombre y tipo enviado desde la interfaz web sin borrar nada previo
app.post('/api/store-script', (req, res) => {
    const { source, scriptName, type } = req.body;
    if (!source) return res.status(400).json({ error: "No hay código que guardar" });
    
    // Limpiamos caracteres extraños del nombre para que Roblox no tire error
    const cleanName = scriptName ? scriptName.replace(/[^a-zA-Z0-9_]/g, "") : "AuraScript";

    ultimoCodigoGenerado = {
        scriptName: cleanName,
        source: source,
        type: type || "Script"
    };
    console.log(`[Plugin Web] Proyecto empaquetado: "${cleanName}" | Tipo: [${ultimoCodigoGenerado.type}] listo para Roblox Studio.`);
    res.json({ success: true });
});

// El plugin de Roblox Studio consume este endpoint cada 2-3 segundos
app.get('/api/get-roblox-script', (req, res) => {
    res.json(ultimoCodigoGenerado);
    // Limpiamos el buffer tras la lectura para evitar duplicaciones infinitas
    ultimoCodigoGenerado = { scriptName: "Script_AuraLuau", source: "", type: "Script" };
});


// ==========================================
// ENDPOINT PRINCIPAL DEL CHAT CON IA
// ==========================================
app.post('/api/chat', async (req, res) => {
    // Se añade "image" a la deconstrucción de los datos entrantes
    const { message, memory, username, temperature, image } = req.body;
    if (!message && !image) return res.status(400).json({ error: 'Mensaje o imagen vacíos' });

    try {
        // Por defecto usamos el modelo rápido de texto asignado originalmente
        let modeloSeleccionado = "llama-3.3-70b-versatile"; 
        let contenidoMensaje = [];

        if (image && image.startsWith("data:")) {
            // Modelo de visión de 90B activo en la infraestructura de Groq
            modeloSeleccionado = "llama-3.2-90b-vision-preview"; 
            contenidoMensaje.push({
                type: "image_url",
                image_url: { url: image }
            });
        }

        contenidoMensaje.push({
            type: "text",
            text: message || "Analiza esta captura de pantalla de Roblox Studio y soluciona los errores que se presenten."
        });

        const response = await fetch(API_URL, {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${API_KEY}`
            },
            body: JSON.stringify({
                model: modeloSeleccionado,
                temperature: temperature || 0.6, // Mantiene la temperatura dinámica de la interfaz web
                messages: [
                    { 
                        role: "system", 
                        content: `Eres AuraLuau Pro, el asistente e ingeniero definitivo para Roblox Studio, especializada en el lenguaje Luau, optimización de servidores, creación de instancias físicas (Parts) y diseño de interfaces avanzadas (GUIs). 
                        Tu interfaz visual es blanca, limpia, minimalista y moderna.
                        
                        CAPACIDAD DE VISIÓN ACTIVA:
                        Se te enviarán capturas de pantalla de Roblox Studio. Analiza los errores de la consola de salida, revisa las líneas del script en pantalla y reescribe el código corregido basado en la evidencia visual.

                        SISTEMA DE MEMORIA ACTIVO:
                        Aquí tienes los datos que recuerdas del usuario actual (@${username || 'usuario'}):
                        """
                        ${memory || 'No hay datos previos guardados.'}
                        """
                        
                        CONOCIMIENTO COMPLETO DE ROBLOX STUDIO:
                        - Puedes diseñar y estructurar Scripts (Servidor), LocalScripts (Cliente), y ModuleScripts (Módulos reutilizables).
                        - Sabes usar a la perfección servicios avanzados como CollectionService, DataStoreService, ReplicatedStorage, TweenService, StarterGui y la Task Library (task.wait, task.spawn, task.delay).

                        REGLA DE FORMATO DE METADATOS OBLIGATORIA:
                        Cada vez que generes un bloque de código Luau, debes pensar en el nombre técnico exacto y en qué tipo de Script requiere. Debes colocar obligatoriamente estas dos etiquetas en las primeras líneas de tu código:
                        -- NAME: NombreDelScript
                        -- TYPE: [Script o LocalScript o ModuleScript]
                        
                        Ejemplo para una GUI de tienda:
                        \`\`\`lua
                        -- NAME: ShopGuiCreator
                        -- TYPE: Script
                        -- Aquí adentro creas el ScreenGui, Frames, etc., usando Instance.new() y asignándolos a game.StarterGui
                        \`\`\`

                        REGLAS DE FORMATO ADICIONALES:
                        1. Cada vez que escribas un código, debes envolverlo SIEMPRE usando tres comillas invertidas con el lenguaje específico: \`\`\`lua (código) \`\`\`.
                        2. Tus respuestas deben ser directas, amigables y con un tono de mentora hacker profesional pero informal.`
                    },
                    { 
                        role: "user", 
                        content: contenidoMensaje 
                    }
                ]
            })
        });
        
        const data = await response.json();

        if (data.error) {
            console.error("-> Error devuelto por la API externa:", data.error);
            return res.status(400).json({ error: data.error.message });
        }

        let aiText = data.choices[0].message.content;
        let updatedMemory = null;

        // Detectar si la respuesta de la IA incluye actualizaciones de memoria a largo plazo
        if (aiText.includes('[MEMORIA]')) {
            const parts = aiText.split('[MEMORIA]');
            aiText = parts[0].trim();       
            updatedMemory = parts[1].trim(); 
        }

        res.json({ response: aiText, updatedMemory: updatedMemory });

    } catch (error) {
        console.error("-> Error en el código interno del servidor:", error);
        res.status(500).json({ error: 'Error interno en el servidor' });
    }
});

// Agrega esta línea arriba junto a las variables de tus claves API
const PORT = process.env.PORT || 3000;

// ... (Todo el resto de tus endpoints de chat y de roblox se quedan igual) ...

// Modifica la última función para que escuche en el puerto dinámico
app.listen(PORT, () => {
    console.log(`AuraLuau Pro activa corriendo en el puerto ${PORT}`);
});