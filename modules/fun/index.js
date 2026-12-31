module.exports = {
  name: 'fun', description: 'Uni pictures, image to GIF, and the tomato and truth nuke reactions.', enabledByDefault: true,
  commands: [require('./uni'), require('./img2gif')], events: [require('./reactions')]
};
