/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  testMatch: [
    '<rootDir>/tests/unit/**/*.test.ts',
    '<rootDir>/tests/unit/**/*.test.tsx',
    '<rootDir>/tests/unit/stores/**/*.test.ts'
  ],
  moduleNameMapper: {
    '^@shared/(.*)$': '<rootDir>/src/shared/$1',
    '^@main/(.*)$': '<rootDir>/src/main/$1',
    '\\.png(\\?asset)?$': '<rootDir>/tests/mocks/fileMock.js'
  },
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        tsconfig: {
          jsx: 'react-jsx',
          esModuleInterop: true,
          allowSyntheticDefaultImports: true,
          module: 'commonjs',
          moduleResolution: 'node',
          target: 'ES2022',
          types: ['jest', 'node'],
          isolatedModules: true
        },
        diagnostics: {
          ignoreCodes: [1343]
        }
      }
    ]
  },
  setupFiles: ['<rootDir>/tests/unit/jest.setup.ts']
}
