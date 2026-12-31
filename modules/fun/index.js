module.exports = {
  name: 'fun', description: 'Uni pictures, anime handshakes, image to GIF, and the tomato and truth nuke reactions.', enabledByDefault: true,
  commands: [require('./uni'), require('./handshake'), require('./img2gif')], events: [require('./reactions')]
};
