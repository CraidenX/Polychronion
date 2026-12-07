# Картинка для мини-карты из дальней карты (пересобирать после изменения map_wc2.jpg)
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
Image.open('map_wc2.jpg').convert('RGB').resize((640, 350), Image.LANCZOS).save('minimap.jpg', quality=85)
