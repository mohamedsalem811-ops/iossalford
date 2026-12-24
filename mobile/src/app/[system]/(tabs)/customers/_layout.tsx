import { TabStack } from '@/components/tab-stack';
import { errorBoundary } from '@/components/error-screen';

/** The customers tab (M3) has its own stack: the list, a customer, their sales, the follow-up. */
export default TabStack;

/** If this screen hits an unexpected error: a retry screen, and the error goes to the log. */
export const ErrorBoundary = errorBoundary('customers/layout');
