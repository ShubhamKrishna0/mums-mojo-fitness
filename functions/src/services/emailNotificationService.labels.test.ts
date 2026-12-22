import { EmailNotificationService } from './emailNotificationService';
import { DIWALI_GALA_EVENT_ID } from '../shared/eventAgeLabels';

describe('event receipt labels', () => {
  const service = new EmailNotificationService({} as any) as any;
  const methods = ['generateStripeConfirmationHTML', 'generateStripeConfirmationText', 'generateZelleConfirmationHTML', 'generateZelleConfirmationText'];
  const transaction = {
    id: 'test-receipt', eventId: DIWALI_GALA_EVENT_ID, amount: 4800, currency: 'usd',
    metadata: { breakdown: [{ attendeeName: 'Test child', ageGroup: '6-10', subtotal: 4800 }] },
  };
  it.each(methods)('%s updates the label while retaining the paid $48 amount', method => {
    const before = JSON.stringify(transaction);
    const receipt = service[method](transaction, { name: 'Test', email: 'test@example.com' }, { title: 'Diwali', date: 'Nov 14' });
    expect(receipt).toContain('Kids (5–12)');
    expect(receipt).toContain('$48.00');
    expect(receipt).not.toContain('$39.50');
    expect(JSON.stringify(transaction)).toBe(before);
  });
  it('does not rename categories on other events', () => {
    const receipt = service.generateStripeConfirmationText({ ...transaction, eventId: 'other-event' },
      { name: 'Test', email: 'test@example.com' }, { title: 'Other', date: 'Nov 14' });
    expect(receipt).toContain('(6-10)');
    expect(receipt).not.toContain('Kids (5–12)');
  });
});
