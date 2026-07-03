import type { Customer, Offer } from "./types.js";
// Disponibles para tu solución:
import { products, productById } from "./data.js";
import { generatePitch } from "./pitch.js";
import { ModelGemma } from "./config/model.openai.js";


/**
 * TODO (candidato): devolvé hasta 3 ofertas para este distribuidor.
 *
 * La lógica debería distinguir dos situaciones:
 *
 *  - Distribuidor que YA compra (tiene historial):
 *      · reposición de lo que reordena seguido,
 *      · cross-sell del portfolio que todavía no lleva (ej: compra Coca pero no Sprite),
 *      · upsell de volumen.
 *
 *  - Distribuidor nuevo o inactivo (historial vacío):
 *      · combo de entrada / bestsellers para que empiece a comprar.
 *
 * Para el mensaje de cada oferta usá generatePitch(product, customer, motivo).
 *
 * Devolvé como máximo 3 ofertas.
 */

const aiModel = new ModelGemma({});



const COMBO_INICIAL_SKUS = ["coca-225", "quilmes-1l", "lays-clasicas"];
export async function recommend(customer: Customer): Promise<Offer[]> {

  const offers: Offer[] = [];


  // Caso: Distribuidor nuevo o inactivo (sin historial)
  if (customer.historial.length === 0) {
    const offerPromise = COMBO_INICIAL_SKUS.map(async sku => {
      const product = productById(sku);
      if (!product) return null;

      const mensaje = await generatePitch(product, customer, "entrada", aiModel);

      return {
        product,
        motivo: "entrada",
        mensaje,
      };
    })

    const offers = await Promise.all(offerPromise);
    return offers.filter((offer): offer is Offer => offer !== null);
  }

  if (customer.frecuenciaDias! > 10) {
    const uniqueSkus = Array.from(
      new Set(customer.historial.map(item => item.sku))
    ).slice(-3);

    const offerPromises = uniqueSkus.map(async sku => {
      const product = productById(sku);
      if (!product) return null;

      const mensaje = await generatePitch(product, customer, "reposicion", aiModel);

      return {
        product,
        motivo: "reposicion",
        mensaje,
      };
    });

    const offersByReposition = await Promise.all(offerPromises);
    return offersByReposition.filter((offer): offer is Offer => offer !== null);
  }



  // Caso: Distribuidor que YA compra (tiene historial)
  // 1. Calcular cuál es el producto más llevado (por suma de cajas)
  const skuCounts: Record<string, number> = {};
  for (const purchase of customer.historial) {
    skuCounts[purchase.sku] = (skuCounts[purchase.sku] || 0) + purchase.cajas;
  }

  console.log(skuCounts);

  let mostPurchasedSku: string | undefined;
  let maxCajas = 0;
  for (const sku in skuCounts) {
    if (skuCounts[sku] > maxCajas) {
      maxCajas = skuCounts[sku];
      mostPurchasedSku = sku;
    }
  }


  if (mostPurchasedSku) {
    const mostPurchasedProduct = productById(mostPurchasedSku);

    if (mostPurchasedProduct) {
      const purchasedSkus = new Set(customer.historial.map(p => p.sku));



      if (mostPurchasedProduct.complementos) {
        for (const compFamilia of mostPurchasedProduct.complementos) {
          let complementProduct = products.find(
            p => p.familia === compFamilia && !purchasedSkus.has(p.id)
          );

          if (!complementProduct) {
            complementProduct = products.find(p => p.familia === compFamilia);
          }

          if (complementProduct) {

            const mensaje = await aiModel.generatePitch(complementProduct, customer, "cross-sell");

            offers.push({
              product: complementProduct,
              motivo: "cross-sell",
              mensaje,
            });
          }
        }
      }

      if (offers.length < 3) {
        const mismaFamiliaProducts = products.filter(
          p => p.familia === mostPurchasedProduct.familia && p.id !== mostPurchasedProduct.id
        );

        for (const prodFamilia of mismaFamiliaProducts) {
          if (offers.length >= 3) break;

          const yaOfertado = offers.some(o => o.product.id === prodFamilia.id);



          if (!yaOfertado) {
            const mensaje = await aiModel.generatePitch(prodFamilia, customer, "entrada");
            offers.push({
              product: prodFamilia,
              motivo: "cross-sell",
              mensaje,
            });
          }
        }
      }
    }
  }

  return offers;
}
