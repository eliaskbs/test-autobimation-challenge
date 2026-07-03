import OpenAI from "openai";
import { Customer, Product } from "../types";

interface Options {
    baseUrl?: string,
    apiKey?: string
}

export class ModelGemma {

    private openai!: OpenAI;

    constructor({ baseUrl = 'http://localhost:12434/engines/v1', apiKey = 'ignored' }: Options) {
        this.openai = new OpenAI({ baseURL: baseUrl, apiKey });
    }


    async generatePitch(product: Product, customer: Customer, motivo: string): Promise<string> {
        const systemPrompt = `Eres un experto en ventas y marketing adaptado al comportamiento del consumidor. 
        Genera un pitch de venta persuasivo, breve (máximo 2 frases) y directo para un distribuidor.`;

        const userPrompt = `
        - Cliente: ${customer.nombre}
        - Hostorial cliente: ${customer.historial}
        - Motivo de la oferta: ${motivo} (ej. cross-sell, entrada)
        - Producto recomendado: ${product.nombre}
        - Precio por caja: $${product.precioCaja}

        Redacta el pitch enfocándote en por qué esta oferta es ideal para ellos en base al motivo proporcionado y en su historial de compra.
        Devuelveme unicamente el pitch para el consumidor.
        `;

        try {
            const response = await this.openai.chat.completions.create({
                model: "ai/gemma3",
                messages: [
                    { role: "system", content: systemPrompt },
                    { role: "user", content: userPrompt }
                ],
                temperature: 0.7
            });

            return response.choices[0]?.message?.content || "Oferta especial para ti";
        } catch (error) {
            console.error("Error llamando al LLM:", error);
            return `[${motivo}] ${customer.nombre}: sumá ${product.nombre} ($${product.precioCaja}/caja).`;
        }
    }
}