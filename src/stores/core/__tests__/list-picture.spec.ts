import { listPicture } from '../list-picture';

describe('listPicture', () => {
  const drawing = { icon: 'beanconqueror-nodo-droplet' };
  const packing = {
    icon: 'beanconqueror-nodo-droplet',
    image: 'assets/img/empirical_water_glacial.png',
  };

  it('shows the first own photo, without the picture of the type beneath it', () => {
    expect(listPicture(packing, { attachments: ['a.jpg', 'b.jpg'] })).toEqual({
      icon: 'beanconqueror-nodo-droplet',
      photo: 'a.jpg',
    });
  });

  it('shows the picture of the type without a photo, else the drawing', () => {
    expect(listPicture(packing, { attachments: [] })).toEqual(packing);
    // Stored data may lack its photos.
    expect(listPicture(drawing, { attachments: undefined })).toEqual(drawing);
  });
});
