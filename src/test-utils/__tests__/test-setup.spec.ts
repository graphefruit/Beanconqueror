describe('The test setup', () => {
  // Jasmine writes out the stack of an error that a describe throws right then.
  const { stack } = new Error('while the spec files load');

  it('names the sources for an error that a describe throws', () => {
    expect(stack).toMatch(/\/test-utils\/__tests__\/test-setup\.spec\.ts:\d+/);
  });
});
