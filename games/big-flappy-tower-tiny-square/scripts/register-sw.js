'use strict';
// Offline service worker disabled: it served files without the COOP/COEP headers the
// main site needs, which made the browser block this game on repeat visits.
// Instead of registering, remove any copy a visitor already has.
{window.C3_RegisterSW=async function C3_RegisterSW(){if(!navigator.serviceWorker)return;try{const regs=await navigator.serviceWorker.getRegistrations();for(const reg of regs){if(reg.scope===new URL("./",location.href).href)await reg.unregister();}}catch(err){}}};
