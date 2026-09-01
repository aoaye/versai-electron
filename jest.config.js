/** @type {import('ts-jest').JestConfigWithTsJest} */

const tsJestTransform = {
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
}

const moduleNameMapper = {
  '^@/(.*)$': '<rootDir>/src/renderer/src/$1',
  '^@shared/(.*)$': '<rootDir>/src/shared/$1',
  '^@main/(.*)$': '<rootDir>/src/main/$1',
  '\\.png(\\?asset)?$': '<rootDir>/tests/mocks/fileMock.js',
  '\\.js\\?url': '<rootDir>/tests/mocks/fileMock.js',
  '\\.css$': '<rootDir>/tests/mocks/styleMock.js'
}

/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/**/*.d.ts'],
  coverageDirectory: 'coverage',
  coverageReporters: ['text-summary', 'lcov'],
  coverageThreshold: {
    global: {
      statements: 28,
      branches: 20,
      functions: 19,
      lines: 28
    }
  },
  modulePathIgnorePatterns: ['<rootDir>/dist/', '<rootDir>/out/'],
  testPathIgnorePatterns: ['/node_modules/', '/dist/', '/out/'],
  projects: [
    {
      displayName: 'node',
      preset: 'ts-jest',
      testEnvironment: 'node',
      roots: ['<rootDir>/tests/unit', '<rootDir>/src'],
      testMatch: ['<rootDir>/tests/unit/**/*.test.ts'],
      moduleNameMapper,
      transform: tsJestTransform,
      setupFiles: ['<rootDir>/tests/unit/jest.setup.ts']
    },
    {
      displayName: 'jsdom',
      preset: 'ts-jest',
      testEnvironment: 'jsdom',
      roots: ['<rootDir>/tests/unit', '<rootDir>/src'],
      testMatch: ['<rootDir>/tests/unit/**/*.test.tsx'],
      moduleNameMapper,
      transform: tsJestTransform,
      setupFiles: ['<rootDir>/tests/unit/jest.setup.ts'],
      setupFilesAfterEnv: ['<rootDir>/tests/unit/jest.jsdom-setup.ts']
    }
  ]
}
