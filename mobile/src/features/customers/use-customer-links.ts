import { router, useSegments } from 'expo-router';

import type { SystemId } from '@/theme';

/**
 * Where the customer pages lead (M3). They open both in the customers tab and inside Management:
 * each stays where it was opened, so back returns to the list or page it came from.
 */
export function useCustomerLinks(system: SystemId) {
  const inTab = (useSegments() as string[])[2] === 'customers';
  const open = (name: 'customer' | 'sale', id: number) =>
    router.push({
      pathname: inTab
        ? name === 'customer'
          ? '/[system]/customers/[id]'
          : '/[system]/customers/sale/[id]'
        : name === 'customer'
          ? '/[system]/more/customer/[id]'
          : '/[system]/more/sale/[id]',
      params: { system, id: String(id) },
    });
  return {
    openCustomer: (id: number) => open('customer', id),
    openSale: (id: number) => open('sale', id),
    openCare: () =>
      router.push({
        pathname: inTab ? '/[system]/customers/care' : '/[system]/more/customer-care',
        params: { system },
      }),
  };
}
