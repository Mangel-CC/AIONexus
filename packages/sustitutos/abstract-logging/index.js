// Registro que no escribe nada. Los métodos no son enumerables, para que un proveedor de registro los sustituya.
'use strict';
const nada = () => {};
module.exports = Object.defineProperties({}, Object.fromEntries(
  ['fatal', 'error', 'warn', 'info', 'debug', 'trace'].map((nivel) => [nivel, { value: nada, writable: true, configurable: true }])));
