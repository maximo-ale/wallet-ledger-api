const commonConfig = {
    testEnvironment: 'node',
    extensionsToTreatAsEsm: ['.ts'],
    transform: {
        '^.+\\.tsx?$': ['ts-jest', {
            useESM: true,
            tsconfig: '<rootDir>/tsconfig.json',
        }],
    },
    moduleNameMapper: {
        '^(\\.{1,2}/.*)\\.js$': '$1',
    },
    clearMocks: true,
};

module.exports = {
    projects: [
        {
            ...commonConfig,
            displayName: 'unit',
            testMatch: ['**/tests/**/*.unit.test.ts'],
            setupFiles: ['<rootDir>/tests/unitSetup.ts'],
        },
        {
            ...commonConfig,
            displayName: 'integration',
            testMatch: [
                '**/tests/**/*.test.ts',
                '!**/tests/**/*.unit.test.ts',
                '!**/tests/**/*.e2e.test.ts',
            ],
            setupFilesAfterEnv: ['<rootDir>/tests/testSetup.ts'],
        },
        {
            ...commonConfig,
            displayName: 'e2e',
            testMatch: [
                '**/tests/**/*.e2e.test.ts',
            ],
        },
    ],
};