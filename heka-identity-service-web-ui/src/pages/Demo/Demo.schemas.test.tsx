import { screen } from '@testing-library/react';

import { routeAgencyGets } from '@/pages/IssueCredential/testUtils';
import {
  createMockApi,
  renderWithProviders,
} from '@/shared/lib/tests/renderWithProviders';

import Demo from './Demo';

jest.mock('@/components/CreateSchema/CreateSchema', () => ({
  CreateSchemaModal: () => null,
}));

// The real schema step (Demo.test.tsx stubs it): the page and the step share the schemas slice
describe('Demo schema step', () => {
  test('lists the demo schemas when the page opens', async () => {
    const api = createMockApi();
    const demoApi = createMockApi();
    routeAgencyGets(demoApi);

    renderWithProviders(<Demo />, { api, demoApi, route: '/demo' });

    expect(await screen.findByText('firstName')).toBeInTheDocument();
    expect(api.get).not.toHaveBeenCalled();
  });
});
