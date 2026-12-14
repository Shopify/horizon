# Release Notes - Version 4.5.1

This update includes fixes and improvements for the cart, product cards, collection and search pages, and the Hero section.

## What's Changed

### Fixes and improvements
* Fixed the cart drawer not closing when shoppers click outside it on desktop. When the cart drawer opens automatically on add to cart, clicking Add to cart, or a product card's Choose button, beside the open drawer keeps it open.
* Improved cart property display reliability.
* Fixed the cart drawer and other side drawers sliding in and out, and the page sliding aside for them, when shoppers have reduced motion turned on.
* Improved collection page loading by trimming the markup of the filters and sort controls.
* Fixed the Featured product section jumping when shoppers change variants. The product media and the Shop Pay installments message no longer disappear and reload on each change.
* Fixed header submenu links not opening on click while the cart drawer is open on desktop.
* Fixed the header menu button being too narrow to tap, and sitting too far from the search icon, on touch devices, and on larger screens when a long menu collapses into the drawer.
* Fixed the Hero section's blurred reflection being cut off by a hard edge when the next section shows collections, products or blog posts in a carousel.
* Fixed the Hero section with Auto height collapsing its image to the height of its content. The image now shows at its full natural height with the content on top, and the section grows when the content is taller than the image. Existing Hero sections with Auto height and blocks now match the height of their image or video. With Auto height, a Hero video now keeps its height while the video file loads, with or without blocks.
* Fixed the arrow keys, Page Up, Page Down, Space, Home and End not scrolling the page on desktop until shoppers first clicked or pressed Tab.
* Fixed the sticky add to cart bar sometimes staying on screen while the product's buy buttons or the footer are in view, after a fast scroll.
* Fixed the Hero section's blurred reflection being cut off by a hard edge when a Carousel section follows it.
* Fixed the browser scrollbar scrolling the product page behind an open product image zoom, so the page now stays in place and closing the zoom returns to the same spot.
* Fixed product cards fading out and back in, instead of moving into place, when shoppers change a second filter or sort option on collection and search pages before the first change finishes animating.
* Search now also opens and closes with Ctrl+K, as it does with Command+K on a Mac. On a Mac, Control+K in a text field keeps deleting to the end of the line. The search button and the search window's close button tell assistive technologies, such as screen readers, about both shortcuts.
* Fixed the product page showing only some of a product's images, and image zoom not opening, after shoppers switch to another product in a combined listing.
* Fixed product card color swatches not changing the card image on hover when the product's only unassigned image is its first image, or when every image is assigned to a variant.
* Fixed a thin line that could show inside the selected variant button on product pages after scrolling down the page and back up.
* Fixed icons, images, carets, and plus icons getting smaller beside a long heading in accordion rows and other collapsible headings, such as in the FAQ section on mobile.
* Fixed Slideshow slide content (heading, text, and buttons) disappearing for a moment and appearing again when the arrows loop from the last slide to the first or from the first slide to the last.
* Crossed out variant swatches and buttons whose combination with the other selected options doesn't exist or is sold out. Before, an earlier option was crossed out only when it was sold out in every combination.
* Fixed product hotspots for sold-out products not opening on mobile and touch devices. A tap now shows the product in the quick add modal, where it stays sold out.
* Fixed the product media corner radius not showing on mobile. With Hint mobile pagination, each media item shows the radius. Corners that meet the edge of the screen stay square.
* Fixed a gap above the Hero image behind a transparent header when the Hero has Auto height and no blocks.
* Fixed the Featured product section keeping the previous product's title, price, image, and selected variant after shoppers switched between products of a combined listing more than once.
* Fixed blog pages that stopped at 50 articles. The blog posts list now loads more articles as shoppers scroll, and shows page links when JavaScript is off, so every article is reachable. Infinite scroll on blog, collection, and search pages also keeps loading when a loaded page is too short to fill the window.
* Fixed page links and other links without an image showing an empty image box in menus that use the Collection images submenu style. These links now show as text links. On desktop, text links that follow each other stack in one column. In the mobile menu drawer, each text link uses the full width of the drawer, with the same spacing between text links as below the image labels.
* Fixed product cards not showing a second image on hover when every other product image is assigned to a variant.
* Fixed collection and search pages with infinite scroll loading the next page of products, and adding its page number to the URL, when shoppers change filters again before the product grid finishes updating.
* Fixed the header menu sometimes keeping a link under "More" when the page's font loaded late, although the link fits.
* Fixed recently viewed products appearing late in the search modal in Safari and in other browsers on iPhone and iPad.
* Improved collection page loading by trimming product card markup, and by no longer listing image sizes larger than the original image.
* Fixed product cards sometimes hiding every color swatch, instead of showing them all, when a shopper clicked the "+" count while the page finished loading.
* Fixed product cards with more color swatches than fit on one line sometimes switching between showing one and two swatches, changing the "+" count beside them, or moving that count onto a second line, while the page finished loading.
* Fixed product card swatches that all moved behind the "+N" counter when a phone or tablet rotated, or a browser window got narrower, after the page loaded. Cards now show the swatches that fit and count only the hidden ones.
* Fixed product videos being cropped in the product media gallery when the aspect ratio is Auto, media is constrained to the screen height, and media fit is set to Contain. Videos now fit inside the gallery the same way images do.
* Improved collection page loading by trimming the quick add markup on product cards.
* Fixed filtering, sorting and loading more products on collection and search pages continuing to fail after a temporary server error, until the page was reloaded.
* Fixed the sticky Add to cart bar being partly hidden behind the cart drawer on wide screens.
* Fixed products disappearing, and slideshows added to the page afterwards not working, when a filter or sort change failed to load on collection and search pages.
