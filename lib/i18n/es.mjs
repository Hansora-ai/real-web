// Spanish for what the server sends: phone notifications, Automation alerts and lifecycle emails. The app's own texts
// are in the app (web/app/lang/es*.js). To add a language: copy this file, translate it and list it in index.mjs.
export default {
  push: {
    videoReady: 'Tu video está listo', imageReady: 'Tu imagen está lista', oneReady: 'Tu creación está lista',
    manyReady: (n) => `Tus ${n} creaciones están listas`, tap: 'Toca para verla en Hansora.', tapVideo: 'Toca para verlo en Hansora.', tapMany: 'Toca para verlas en Hansora.',
    handoff_requested: 'Un cliente te necesita', order_created: 'Pedido nuevo', booking_created: 'Reserva nueva',
    booking_cancelled: 'Reserva cancelada', lead_created: 'Cliente potencial nuevo', test: 'Las notificaciones funcionan'
  },
  alertEmail: {
    order_created: (d) => `Pedido nuevo #${d.reference} · ${d.business}`,
    booking_created: (d) => `Reserva nueva #${d.reference} · ${d.time}`,
    booking_cancelled: (d) => `Reserva #${d.reference} cancelada · ${d.time}`,
    handoff_requested: (d) => `Un cliente necesita a una persona · ${d.business}`,
    lead_created: (d) => `Cliente potencial nuevo · ${d.business}`,
    test: (d) => `Notificación de prueba · ${d.business}`,
    labels: { Customer: 'Cliente', Channel: 'Canal', Time: 'Hora', Details: 'Detalles' }, open: 'Abrir en Hansora'
  },
  subjects: { abandoned: 'Tu compra quedó sin terminar', prices: 'Una pregunta rápida sobre los precios', welcome: 'Crea sin suscripción mensual', credits_used: (made) => `Hiciste ${made} con Hansora` },
  creditsUsed: {
    greeting: 'Hola:', words: { video: 'video', videos: 'videos', image: 'imagen', images: 'imágenes' },
    videosMade: 'videos hechos', imagesMade: 'imágenes hechas',
    usedUp: [['Se acabaron tus créditos gratis. Esto es', 'Esto es'], ['Se acabaron tus créditos gratis. Los paquetes', 'Los paquetes']],
    text: ({ made, creditsSpent, model, usedUp }) => [`Hiciste ${made} con Hansora${usedUp ? ' y se acabaron tus créditos gratis' : ''}.`, `Hasta ahora: ${creditsSpent} créditos usados, ${made}, modelo más usado: ${model}.`]
  },
  // Every sentence of the English templates. scripts/build-lifecycle-templates.mjs stops when one is missing.
  emails: {
    'You left checkout unfinished': 'Tu compra quedó sin terminar', 'Hey — looks like payment didn’t finish.': 'Hola: parece que el pago no se completó.', 'Checkout': 'Compra',
    'Your checkout is still waiting.': 'Tu compra te espera.', 'Continue checkout →': 'Continuar la compra →', 'The credits you started buying are still waiting.': 'Los créditos que empezaste a comprar te esperan.',
    'Credit packs': 'Paquetes de créditos', '30% off right now': '30% de descuento ahora', 'credits': 'créditos', 'Launch price': 'Precio de lanzamiento',
    'SAVE $5': 'AHORRA $5', 'SAVE $25': 'AHORRA $25', 'MOST POPULAR': 'EL MÁS ELEGIDO', 'BEST VALUE': 'MEJOR PRECIO', 'MOST POPULAR · SAVE $10': 'EL MÁS ELEGIDO · AHORRA $10', 'BEST VALUE · SAVE $50': 'MEJOR PRECIO · AHORRA $50',
    '+200 free': '+200 gratis', '+600 free': '+600 gratis', '+1,500 free': '+1,500 gratis', 'View credit packs': 'Ver paquetes de créditos', 'Need help? Just reply.': '¿Necesitas ayuda? Solo responde.',
    'Reply to this email if you need help.': 'Responde a este correo si necesitas ayuda.', 'You received this because you have a Hansora account.': 'Recibiste este correo porque tienes una cuenta de Hansora.',
    'You received this because you created a Hansora account.': 'Recibiste este correo porque creaste una cuenta de Hansora.', 'Unsubscribe': 'Darse de baja',
    "You've made {{videos}} {{videos_word}} with Hansora": 'Hiciste {{videos}} {{videos_word}} con Hansora', "You've made {{videos}} {{videos_word}} with Hansora.": 'Hiciste {{videos}} {{videos_word}} con Hansora.',
    'Your free credits are used up. Here is what each credit pack gets you, based on how you create.': 'Se acabaron tus créditos gratis. Esto es lo que te da cada paquete, según lo que creas.',
    'Your Hansora so far': 'Tu Hansora hasta ahora', 'Your free credits are used up. Credit packs are 30% off right now, and they never expire.': 'Se acabaron tus créditos gratis. Los paquetes de créditos tienen 30% de descuento ahora y no caducan.',
    'Keep creating →': 'Seguir creando →', "Here is what you've created so far, and what each credit pack includes.": 'Esto es lo que has creado hasta ahora y lo que incluye cada paquete de créditos.',
    'credits spent': 'créditos usados', 'videos made': 'videos hechos', 'your top model': 'tu modelo más usado', 'What each pack gets you': 'Lo que te da cada paquete', 'Pay once, credits never expire.': 'Pagas una vez, los créditos no caducan.',
    '900 credits': '900 créditos', '2,000 credits': '2,000 créditos', '5,100 credits': '5,100 créditos', '10,500 credits': '10,500 créditos', 'up to': 'hasta',
    '300 images': '300 imágenes', '666 images': '666 imágenes', '1700 images': '1700 imágenes', '3500 images': '3500 imágenes', '90 audio': '90 audios', '200 audio': '200 audios', '510 audio': '510 audios', '1050 audio': '1050 audios',
    'Video, image and audio counts depend on the model, length and quality you pick.': 'La cantidad de videos, imágenes y audios depende del modelo, la duración y la calidad que elijas.',
    'Hansora runs on credits, not a monthly plan. Credit packs are 30% off right now.': 'Hansora funciona con créditos, no con un plan mensual. Los paquetes tienen 30% de descuento ahora.', 'Pay as you go · 30% off': 'Paga por uso · 30% de descuento',
    'Create without a': 'Crea sin', 'monthly subscription.': 'suscripción mensual.', 'Create without a monthly subscription.': 'Crea sin suscripción mensual.',
    'Hansora runs on credits. Buy a pack once, use it on images, video and audio whenever you like. Credit packs are 30% off right now.': 'Hansora funciona con créditos. Compra un paquete una vez y úsalo en imágenes, videos y audio cuando quieras. Los paquetes tienen 30% de descuento ahora.',
    'Get credits →': 'Conseguir créditos →', 'Hi there,': 'Hola:', 'Thanks for joining Hansora. Your account is ready. Here is how credits work.': 'Gracias por unirte a Hansora. Tu cuenta está lista. Así funcionan los créditos.',
    'Buy once': 'Compra una vez', 'One payment. No monthly plan, no renewal.': 'Un solo pago. Sin plan mensual ni renovación.', 'Never expire': 'No caducan', 'Credits stay in your account until you use them.': 'Los créditos se quedan en tu cuenta hasta que los uses.',
    'Any model': 'Cualquier modelo', 'Kling, Veo, Seedance, Nano Banana and more.': 'Kling, Veo, Seedance, Nano Banana y más.', 'Questions about credits or models? Reply to this email and our team will help.': '¿Preguntas sobre créditos o modelos? Responde a este correo y nuestro equipo te ayudará.',
    'The Hansora team': 'El equipo de Hansora', 'Quick question about prices': 'Una pregunta rápida sobre los precios', 'Hansora runs on pay-as-you-go credits. Credit packs are 30% off right now.': 'Hansora funciona con créditos de pago por uso. Los paquetes tienen 30% de descuento ahora.',
    'Credits, without a monthly subscription.': 'Créditos, sin suscripción mensual.', 'Noticed you opened Hansora prices.': 'Vimos que abriste los precios de Hansora.', 'Was anything unclear or was there an issue?': '¿Algo no estaba claro o hubo un problema?',
    'If yes — just reply to this email.': 'Si es así, solo responde a este correo.',
    // plain-text versions
    'Continue checkout:': 'Continuar la compra:', 'View credit packs:': 'Ver paquetes de créditos:', 'Unsubscribe:': 'Darse de baja:', 'Credit packs are 30% off right now and never expire:': 'Los paquetes de créditos tienen 30% de descuento ahora y no caducan:'
  },
  packLine: (m) => `- ${m[1]} créditos${m[2] ? ` (${m[2].replace(' free', ' gratis')})` : ''}: ${m[3]} (antes ${m[4]}). Hasta ${m[5]} videos / ${m[6]} imágenes / ${m[7]} audios`
};
