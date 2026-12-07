declare namespace App {
  interface Locals {
    role: import('./lib/auth').Role | null;
  }
}
