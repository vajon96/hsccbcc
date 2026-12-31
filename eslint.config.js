import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'public/vendor/**/*', 'functions/node_modules/**/*'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
