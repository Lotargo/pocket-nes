import { dpadButtons, slideButton, type TouchTarget } from './touch-input';

describe('Touch D-pad', () => {
  it('lets a thumb roll through all eight sectors without lifting', () => {
    expect(dpadButtons(0, -0.8, [])).toEqual(['UP']);
    expect(dpadButtons(0.6, -0.6, ['UP'])).toEqual(['RIGHT', 'UP']);
    expect(dpadButtons(0.8, 0, ['RIGHT', 'UP'])).toEqual(['RIGHT']);
    expect(dpadButtons(0.6, 0.6, ['RIGHT'])).toEqual(['RIGHT', 'DOWN']);
    expect(dpadButtons(0, 0.8, ['RIGHT', 'DOWN'])).toEqual(['DOWN']);
    expect(dpadButtons(-0.6, 0.6, ['DOWN'])).toEqual(['LEFT', 'DOWN']);
    expect(dpadButtons(-0.8, 0, ['LEFT', 'DOWN'])).toEqual(['LEFT']);
    expect(dpadButtons(-0.6, -0.6, ['LEFT'])).toEqual(['LEFT', 'UP']);
  });

  it('ignores small movements near the centre and releases far outside the pad', () => {
    expect(dpadButtons(0.18, 0, [])).toEqual([]);
    expect(dpadButtons(0.18, 0, ['RIGHT'])).toEqual(['RIGHT']);
    expect(dpadButtons(0.09, 0.09, ['RIGHT'])).toEqual([]);
    expect(dpadButtons(-1.2, 0, ['LEFT'])).toEqual(['LEFT']);
    expect(dpadButtons(-1.6, 0, ['LEFT'])).toEqual([]);
  });

  it('resists jitter at the boundary between a straight and a diagonal', () => {
    expect(dpadButtons(1, -0.4, ['RIGHT'])).toEqual(['RIGHT']);
    expect(dpadButtons(1, -0.4, ['RIGHT', 'UP'])).toEqual(['RIGHT', 'UP']);
  });
});

describe('Touch action buttons', () => {
  const targets: TouchTarget[] = [
    { key: 'A', x: 24, y: 90, radius: 24 },
    { key: 'B', x: 80, y: 80, radius: 24 },
    { key: 'Y', x: 80, y: 24, radius: 24 },
  ];

  it('bridges gaps and changes rows without sticking to the original target', () => {
    expect(slideButton(24, 90, targets)).toEqual(['A']);
    expect(slideButton(53, 85, targets, 'A')).toEqual(['A']);
    expect(slideButton(51, 85, targets, 'B')).toEqual(['B']);
    expect(slideButton(61, 85, targets, 'A')).toEqual(['B']);
    expect(slideButton(80, 24, targets, 'B')).toEqual(['Y']);
    expect(slideButton(140, 50, targets, 'Y')).toEqual([]);
  });
});
