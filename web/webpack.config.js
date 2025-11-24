const path = require('path');

module.exports = {
  mode: 'development',
  entry: './src/index.js',
  output: {
    filename: 'bundle.js',
    path: path.resolve(__dirname, 'dist'),
    publicPath: '/dist/'
  },
  devServer: {
    static: {
      directory: path.join(__dirname, '.'),
    },
    compress: true,
    port: 9000,
  },
  resolve: {
    fallback: {
      "net": false,
      "tls": false,
      "fs": false,
      "child_process": false
    }
  },
  performance: {
    hints: false
  },
  externals: {
    "ice": "ice"
  },
  ignoreWarnings: [/Critical dependency: require function is used/]
};
