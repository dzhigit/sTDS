<?php
   $sengine = array();
   $sengine[] = array('name'=>'Google-Blogsearch','url'=>'blogsearch.google.','host'=>'blogsearch.google.com','query_field'=>'q');
   $sengine[] = array('name'=>'Twitter Search','url'=>'search.twitter.com','host'=>'search.twitter.com','query_field'=>'q');
   $sengine[] = array('name'=>'Yahoo-com','url'=>'yahoo.com','host'=>'yahoo.com','query_field'=>'p');
   $sengine[] = array('name'=>'MSN-Live','url'=>'search.live.com','host'=>'search.live.com','query_field'=>'q');
   $sengine[] = array('name'=>'MSN','url'=>'search.msn.com','host'=>'search.msn.','query_field'=>'q');
   $sengine[] = array('name'=>'Alltheweb','url'=>'alltheweb.com','host'=>'alltheweb.com','query_field'=>'q');
   $sengine[] = array('name'=>'Ask','url'=>'ask.com','host'=>'ask.com','query_field'=>'q');
   $sengine[] = array('name'=>'LookSmart','url'=>'looksmart.com','host'=>'search.looksmart.com','query_field'=>'qt');
   $sengine[] = array('name'=>'Altavista','url'=>'altavista.com','host'=>'altavista.com','query_field'=>'q');
   $sengine[] = array('name'=>'Web-De','url'=>'web.de','host'=>'suche.web.de','query_field'=>'su');
   $sengine[] = array('name'=>'Fireball','url'=>'fireball.de','host'=>'suche.fireball.de','query_field'=>'query');
   $sengine[] = array('name'=>'Lycos-De','url'=>'lycos.de','host'=>'suche.lycos.de','query_field'=>'query');
   $sengine[] = array('name'=>'Lycos-Com','url'=>'lycos.com','host'=>'search.lycos.com','query_field'=>'query');
   $sengine[] = array('name'=>'AOL','url'=>'aolsearch.aol.com','host'=>'aolsearch.aol.com','query_field'=>'query');
   $sengine[] = array('name'=>'M.Yandex_RU','url'=>'m.yandex.ru','host'=>'m.yandex.ru','query_field'=>'query');
   $sengine[] = array('name'=>'Yandex_RU','url'=>'yandex.ru','host'=>'yandex.ru','query_field'=>'text');
   $sengine[] = array('name'=>'Rambler_RU','url'=>'rambler.ru','host'=>'rambler.ru','query_field'=>'query');
   $sengine[] = array('name'=>'ICQ_SE','url'=>'search.icq.com','host'=>'search.icq.com','query_field'=>'q');
   $sengine[] = array('name'=>'Google','url'=>'google.com','host'=>'google','query_field'=>'q');
   $sengine[] = array('name'=>'Bing','url'=>'bing.com','host'=>'bing.com','query_field'=>'q');
   $sengine[] = array('name'=>'QIP_RU','url'=>'qip.ru','host'=>'qip.ru','query_field'=>'query');
   $sengine[] = array('name'=>'Mail_RU','url'=>'mail.ru','host'=>'go.mail.ru','query_field'=>'q');
   $sengine[] = array('name'=>'Poisk_RU','url'=>'poisk.ru','host'=>'poisk.ru','query_field'=>'text');
   $sengine[] = array('name'=>'DaemonSearch_RU','url'=>'daemon-search.com','host'=>'daemon-search.com','query_field'=>'q');
   $sengine[] = array('name'=>'UkrNet_RU','url'=>'ukr.net','host'=>'search.ukr.net','query_field'=>'search_query');
   $sengine[] = array('name'=>'Aport_RU','url'=>'aport.ru','host'=>'sm.aport.ru','query_field'=>'r');
   $sengine[] = array('name'=>'Nagma_RU','url'=>'nigma.ru','host'=>'nigma.ru','query_field'=>'s');
   $sengine[] = array('name'=>'Webalta_RU','url'=>'webalta.ru','host'=>'webalta.','query_field'=>'q');
   $sengine[] = array('name'=>'Bigmir_RU','url'=>'bigmir.net','host'=>'search.bigmir.net','query_field'=>'z');
   $sengine[] = array('name'=>'Meta_UA','url'=>'meta.ua','host'=>'meta.ua','query_field'=>'q');
   


   function getInfo($url)
    {
      global $sengine;

      $url = utf8_to_cp1251(htmlspecialchars_decode_(urldecode($url)));
      // no search engines in the db? then no need to search ...
      if (!is_array($sengine))
        return false;

      $url_info = parse_url($url); // parse the url

      // check each search engine in the database
      foreach ($sengine as $se)
      {
         // if the host of the search engine matches
         // the one of the url we have successfully
         // located the search engine
         if (stristr( $url, $se['host'] ))
         {
            // parse the query
            parse_str($url_info['query'], $query_info);
            // return all information
            if(empty($query_info[$se['query_field']]))
              {
                $sq = $se['query_field'];
                $regexp = "#^.*\?".$sq."=(.*?)[&]{0,1}.*$#is";
                preg_match($regexp, $url, $rrr);
                $query_info[$se['query_field']] = $rrr[1];
              }

            $rez = array('sengine_name'=>$se['name'],
                         'sengine_url'=>$se['url'],
                         'query'=>$query_info[$se['query_field']],
                         'url'=>$url);
            return $rez;
         }
      }
      // if no search engine was found return false
      return false;
   }

?>